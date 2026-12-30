export interface CachedChannel {
  avatarUrl: string | null;
  displayName: string;
  followersCount: number | null;
  fetchedAt: number;
}

const STORAGE_INDEX_KEY = 'voyage:v1:channel:lru';
const KEY_PREFIX = 'voyage:v1:channel:';
const MAX_LRU_ENTRIES = 200;
const FRESH_MS = 24 * 60 * 60 * 1000; // 24 hours
const STALE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const NEGATIVE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const FETCH_TIMEOUT_MS = 4000;
const RATE_WINDOW_MS = 10_000;
const RATE_MAX_PER_WINDOW = 10;

const memoryCache = new Map<string, CachedChannel>();
const inFlight = new Map<string, Promise<CachedChannel | null>>();
const negativeCache = new Map<string, number>();
const instanceTimestamps = new Map<string, number[]>();

function makeKey(instance: string, handle: string): string {
  return `${instance}:${handle}`;
}

function readLruIndex(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_INDEX_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function writeLruIndex(index: string[]): void {
  try {
    localStorage.setItem(STORAGE_INDEX_KEY, JSON.stringify(index));
  } catch {
    // Ignore storage quota errors
  }
}

function readFromStorage(key: string): CachedChannel | null {
  try {
    const raw = localStorage.getItem(`${KEY_PREFIX}${key}`);
    if (!raw) return null;
    return JSON.parse(raw) as CachedChannel;
  } catch {
    return null;
  }
}

function writeToStorage(key: string, entry: CachedChannel): void {
  try {
    const index = readLruIndex().filter((k) => k !== key);
    index.push(key);
    while (index.length > MAX_LRU_ENTRIES) {
      const evicted = index.shift();
      if (evicted) {
        localStorage.removeItem(`${KEY_PREFIX}${evicted}`);
      }
    }
    localStorage.setItem(`${KEY_PREFIX}${key}`, JSON.stringify(entry));
    writeLruIndex(index);
  } catch {
    // Ignore storage quota errors
  }
}

async function waitForRateLimit(instance: string): Promise<void> {
  const now = Date.now();
  const stamps = (instanceTimestamps.get(instance) ?? []).filter(
    (t) => now - t < RATE_WINDOW_MS,
  );
  if (stamps.length >= RATE_MAX_PER_WINDOW) {
    const waitMs = RATE_WINDOW_MS - (now - stamps[0]) + 50;
    await new Promise((r) => setTimeout(r, waitMs));
  }
  const updated = (instanceTimestamps.get(instance) ?? []).filter(
    (t) => Date.now() - t < RATE_WINDOW_MS,
  );
  updated.push(Date.now());
  instanceTimestamps.set(instance, updated);
}

interface PeerTubeAvatar {
  path: string;
  width?: number;
}

interface PeerTubeChannelResponse {
  displayName?: string;
  followersCount?: number;
  avatar?: PeerTubeAvatar | null;
  avatars?: PeerTubeAvatar[];
}

function pickBestAvatarUrl(
  instance: string,
  data: PeerTubeChannelResponse,
): string | null {
  const list = data.avatars?.length
    ? data.avatars
    : data.avatar
      ? [data.avatar]
      : [];
  if (list.length === 0) return null;

  const sorted = [...list].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  const atLeast2x = sorted.find((a) => (a.width ?? 0) >= 80);
  const chosen = atLeast2x ?? sorted[sorted.length - 1];
  if (!chosen?.path) return null;
  return chosen.path.startsWith('http')
    ? chosen.path
    : `https://${instance}${chosen.path}`;
}

async function fetchChannelFromInstance(
  instance: string,
  handle: string,
): Promise<CachedChannel | null> {
  const key = makeKey(instance, handle);
  const existing = inFlight.get(key);
  if (existing) return existing;

  const promise = (async () => {
    try {
      await waitForRateLimit(instance);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

      const res = await fetch(
        `https://${instance}/api/v1/video-channels/${encodeURIComponent(handle)}`,
        { signal: controller.signal },
      );
      clearTimeout(timer);

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const data = (await res.json()) as PeerTubeChannelResponse;
      const entry: CachedChannel = {
        avatarUrl: pickBestAvatarUrl(instance, data),
        displayName: data.displayName ?? handle,
        followersCount:
          typeof data.followersCount === 'number' ? data.followersCount : null,
        fetchedAt: Date.now(),
      };

      memoryCache.set(key, entry);
      writeToStorage(key, entry);
      negativeCache.delete(key);
      return entry;
    } catch {
      negativeCache.set(key, Date.now());
      return null;
    } finally {
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, promise);
  return promise;
}

export async function getChannelInfo(
  instance: string,
  handle: string,
): Promise<CachedChannel | null> {
  if (!instance || !handle) return null;
  const key = makeKey(instance, handle);
  const now = Date.now();

  const negAt = negativeCache.get(key);
  if (negAt && now - negAt < NEGATIVE_TTL_MS) {
    return memoryCache.get(key) ?? readFromStorage(key) ?? null;
  }

  let cached = memoryCache.get(key) ?? null;
  if (!cached) {
    cached = readFromStorage(key);
    if (cached) {
      memoryCache.set(key, cached);
    }
  }

  if (cached) {
    const age = now - cached.fetchedAt;
    if (age < FRESH_MS) {
      return cached;
    }
    if (age < STALE_MS) {
      // Stale-while-revalidate: return immediately, refresh in background
      void fetchChannelFromInstance(instance, handle);
      return cached;
    }
  }

  return fetchChannelFromInstance(instance, handle);
}
