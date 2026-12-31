import {
  DEFAULT_SEPIA_SEARCH_URL,
  type NormalizedVideo,
} from 'peertube-federated-search';
import type { VoyageSettings } from '../settings';

export interface ChannelRef {
  host: string;
  handle: string;
  displayName?: string;
}

export interface ChannelSummary {
  handle: string;
  displayName: string;
  host: string;
  url: string;
  description: string;
  support: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
  followersCount: number | null;
  videosCount: number | null;
  ownerName: string | null;
  ownerDisplayName: string | null;
  matchScore: number;
}

export interface ChannelPlaylist {
  id: string;
  displayName: string;
  description: string;
  videosLength: number;
  thumbnailUrl: string;
  updatedAt: string;
  url: string;
}

interface RawImage {
  path?: string;
  url?: string;
  fileUrl?: string;
  width?: number;
}

interface RawChannel {
  name?: string;
  displayName?: string;
  host?: string;
  url?: string;
  description?: string | null;
  support?: string | null;
  avatar?: RawImage | null;
  avatars?: RawImage[];
  banner?: RawImage | null;
  banners?: RawImage[];
  followersCount?: number;
  videosCount?: number;
  ownerAccount?: {
    name?: string;
    displayName?: string;
  } | null;
}

interface RawPeerTubeVideo {
  uuid?: string;
  id?: string | number;
  shortUUID?: string;
  name?: string;
  description?: string | null;
  truncatedDescription?: string | null;
  thumbnailPath?: string | null;
  previewPath?: string | null;
  thumbnails?: RawImage[];
  isLive?: boolean;
  views?: number;
  likes?: number | null;
  dislikes?: number | null;
  duration?: number;
  publishedAt?: string;
  createdAt?: string;
  url?: string;
  embedPath?: string;
  language?: { id?: string; label?: string } | null;
  category?: { id?: number; label?: string } | null;
  channel?: {
    name?: string;
    displayName?: string;
    host?: string;
  };
  account?: {
    name?: string;
    displayName?: string;
    host?: string;
  };
}

interface RawPlaylist {
  id?: number | string;
  uuid?: string;
  displayName?: string;
  description?: string | null;
  videosLength?: number;
  thumbnailPath?: string | null;
  updatedAt?: string;
  url?: string;
}

function resolveImg(host: string, img?: RawImage | null): string | null {
  if (!img) return null;
  const candidate = img.fileUrl || img.url || img.path;
  if (!candidate) return null;
  if (candidate.startsWith('http://') || candidate.startsWith('https://')) {
    return candidate;
  }
  return `https://${host}${candidate.startsWith('/') ? '' : '/'}${candidate}`;
}

function pickImage(
  host: string,
  list?: RawImage[],
  fallback?: RawImage | null,
  minWidth = 80,
): string | null {
  const items = list && list.length > 0 ? list : fallback ? [fallback] : [];
  if (items.length === 0) return null;
  const sorted = [...items].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  const chosen = sorted.find((i) => (i.width ?? 0) >= minWidth) ?? sorted[sorted.length - 1];
  return resolveImg(host, chosen);
}

function computeChannelMatchScore(query: string, raw: RawChannel): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const display = (raw.displayName ?? '').trim().toLowerCase();
  const handle = (raw.name ?? '').trim().toLowerCase();
  const handleClean = handle.replace(/[._-]+/g, ' ');

  if (display === q || handle === q || handleClean === q) return 100;
  if (display.startsWith(q) || handle.startsWith(q) || handleClean.startsWith(q)) return 92;
  if (display.includes(q) || handle.includes(q) || handleClean.includes(q)) return 82;

  const words = q.split(/\s+/).filter(Boolean);
  if (words.length > 0) {
    const target = `${display} ${handleClean}`;
    const hits = words.filter((w) => target.includes(w)).length;
    if (hits === words.length) return 78;
    if (hits > 0) return Math.round((hits / words.length) * 60);
  }
  return 0;
}

function mapRawChannel(raw: RawChannel, fallbackHost: string, score = 0): ChannelSummary | null {
  const handle = (raw.name ?? '').trim();
  const host = (raw.host ?? fallbackHost).trim();
  if (!handle || !host) return null;

  return {
    handle,
    displayName: (raw.displayName ?? handle).trim(),
    host,
    url: raw.url ?? `https://${host}/c/${encodeURIComponent(handle)}`,
    description: (raw.description ?? '').trim(),
    support: raw.support ? raw.support.trim() : null,
    avatarUrl: pickImage(host, raw.avatars, raw.avatar, 80),
    bannerUrl: pickImage(host, raw.banners, raw.banner, 600),
    followersCount: typeof raw.followersCount === 'number' ? raw.followersCount : null,
    videosCount: typeof raw.videosCount === 'number' ? raw.videosCount : null,
    ownerName: raw.ownerAccount?.name ?? null,
    ownerDisplayName: raw.ownerAccount?.displayName ?? null,
    matchScore: score,
  };
}

export interface ChannelSearchResult {
  channels: ChannelSummary[];
  total: number;
  nextStart: number;
  hasMore: boolean;
}

const CHANNEL_BATCH_SIZE = 50;
const CHANNEL_MAX_AUTO_BATCHES = 3;

async function fetchChannelBatch(
  baseUrl: string,
  query: string,
  start: number,
  count: number,
  signal?: AbortSignal,
): Promise<{ rows: RawChannel[]; total: number }> {
  const url = `${baseUrl}/api/v1/search/video-channels?search=${encodeURIComponent(query)}&start=${start}&count=${count}`;
  const res = await fetch(url, { signal });
  if (!res.ok) return { rows: [], total: 0 };
  const data = (await res.json()) as { data?: RawChannel[]; total?: number };
  return {
    rows: Array.isArray(data.data) ? data.data : [],
    total: typeof data.total === 'number' ? data.total : 0,
  };
}

export async function searchChannels(
  query: string,
  settings: VoyageSettings,
  options: {
    startOffset?: number;
    maxBatches?: number;
    signal?: AbortSignal;
  } = {},
): Promise<ChannelSearchResult> {
  const q = query.trim();
  if (!q || q.length < 2) {
    return { channels: [], total: 0, nextStart: 0, hasMore: false };
  }

  const usingCustom =
    settings.adapterSearchMode === 'custom' && settings.customEndpointUrl.trim().length > 0;
  const baseUrl = (usingCustom ? settings.customEndpointUrl : DEFAULT_SEPIA_SEARCH_URL)
    .trim()
    .replace(/\/+$/, '');
  const fallbackHost = baseUrl.replace(/^https?:\/\//i, '');

  const startOffset = options.startOffset ?? 0;
  const maxBatches = options.maxBatches ?? CHANNEL_MAX_AUTO_BATCHES;
  const byKey = new Map<string, ChannelSummary>();

  const addRows = (rows: RawChannel[], hostFallback: string) => {
    for (const raw of rows) {
      const score = computeChannelMatchScore(q, raw);
      if (score < 70) continue;
      const mapped = mapRawChannel(raw, hostFallback, score);
      if (!mapped) continue;
      const key = `${mapped.host.toLowerCase()}:${mapped.handle.toLowerCase()}`;
      const existing = byKey.get(key);
      if (!existing || mapped.matchScore > existing.matchScore) {
        byKey.set(key, mapped);
      }
    }
  };

  // On the first search, also query configured Direct Federation instances in parallel
  // so major channels are found even when Sepia Search ranks description matches higher.
  const fedPromise =
    startOffset === 0 && !usingCustom
      ? Promise.allSettled(
          settings.federationInstances.map((host) =>
            fetchChannelBatch(`https://${host}`, q, 0, 10, options.signal).then((r) => ({
              host,
              rows: r.rows,
            })),
          ),
        )
      : null;

  let total = 0;
  let nextStart = startOffset;
  let hasMore = false;

  for (let i = 0; i < maxBatches; i++) {
    if (options.signal?.aborted) break;
    const batch = await fetchChannelBatch(
      baseUrl,
      q,
      nextStart,
      CHANNEL_BATCH_SIZE,
      options.signal,
    );
    total = batch.total;
    addRows(batch.rows, fallbackHost);
    nextStart += batch.rows.length;
    hasMore = batch.rows.length > 0 && nextStart < total;

    if (byKey.size > 0 || !hasMore) break;
  }

  if (fedPromise) {
    const settled = await fedPromise;
    for (const item of settled) {
      if (item.status === 'fulfilled') {
        addRows(item.value.rows, item.value.host);
      }
    }
  }

  const channels = Array.from(byKey.values()).sort((a, b) => {
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    return (b.followersCount ?? 0) - (a.followersCount ?? 0);
  });

  return { channels, total, nextStart, hasMore };
}

export async function fetchChannelDetails(
  host: string,
  handle: string,
  signal?: AbortSignal,
): Promise<ChannelSummary | null> {
  const url = `https://${encodeURIComponent(host)}/api/v1/video-channels/${encodeURIComponent(handle)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) return null;
  const raw = (await res.json()) as RawChannel;
  return mapRawChannel(raw, host, 100);
}

export async function fetchChannelVideos(
  host: string,
  handle: string,
  options: {
    sort?: '-publishedAt' | 'publishedAt' | '-views' | '-likes';
    isLive?: boolean;
    start?: number;
    count?: number;
    signal?: AbortSignal;
  } = {},
): Promise<{ videos: NormalizedVideo[]; total: number }> {
  const params = new URLSearchParams({
    sort: options.sort ?? '-publishedAt',
    start: String(options.start ?? 0),
    count: String(options.count ?? 24),
  });
  if (typeof options.isLive === 'boolean') {
    params.set('isLive', String(options.isLive));
  }

  const url = `https://${encodeURIComponent(host)}/api/v1/video-channels/${encodeURIComponent(handle)}/videos?${params.toString()}`;
  const res = await fetch(url, { signal: options.signal });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = (await res.json()) as { total?: number; data?: RawPeerTubeVideo[] };
  const rows = Array.isArray(data.data) ? data.data : [];

  const videos: NormalizedVideo[] = rows.map((v) => {
    const id = String(v.uuid ?? v.id ?? '');
    const thumb =
      (v.thumbnailPath ? `https://${host}${v.thumbnailPath}` : '') ||
      pickImage(host, v.thumbnails, null, 200) ||
      '';
    const chanHost = v.channel?.host ?? host;
    const chanHandle = v.channel?.name ?? handle;
    return {
      id,
      shortUUID: v.shortUUID,
      title: v.name ?? 'Untitled',
      description: v.description ?? v.truncatedDescription ?? '',
      descriptionTruncated: Boolean(!v.description && v.truncatedDescription),
      tags: [],
      thumbnailUrl: thumb,
      previewUrl: v.previewPath ? `https://${host}${v.previewPath}` : undefined,
      isLive: Boolean(v.isLive),
      views: typeof v.views === 'number' ? v.views : 0,
      likes: typeof v.likes === 'number' ? v.likes : null,
      dislikes: typeof v.dislikes === 'number' ? v.dislikes : null,
      comments: null,
      durationSeconds: typeof v.duration === 'number' ? v.duration : 0,
      publishedAt: v.publishedAt ?? v.createdAt ?? new Date(0).toISOString(),
      channel: v.channel?.displayName ?? v.account?.displayName ?? chanHandle,
      channelHandle: chanHandle,
      account: v.account?.displayName ?? v.channel?.displayName ?? chanHandle,
      accountHandle: v.account?.name ?? chanHandle,
      nsfw: false,
      instance: chanHost,
      instances: [chanHost],
      language: v.language?.id ?? '',
      category: v.category?.label ?? '',
      categoryId: typeof v.category?.id === 'number' ? v.category.id : null,
      embedPath: v.embedPath,
      videoUrl: v.url ?? `https://${chanHost}/w/${v.shortUUID ?? id}`,
      source: 'instance',
      enriched: false,
    };
  });

  return {
    videos,
    total: typeof data.total === 'number' ? data.total : videos.length,
  };
}

export async function fetchChannelPlaylists(
  host: string,
  handle: string,
  signal?: AbortSignal,
): Promise<ChannelPlaylist[]> {
  const url = `https://${encodeURIComponent(host)}/api/v1/video-channels/${encodeURIComponent(handle)}/video-playlists?count=24`;
  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const data = (await res.json()) as { data?: RawPlaylist[] };
  const rows = Array.isArray(data.data) ? data.data : [];

  return rows.map((p) => {
    const id = String(p.uuid ?? p.id ?? '');
    return {
      id,
      displayName: p.displayName ?? 'Untitled playlist',
      description: (p.description ?? '').trim(),
      videosLength: typeof p.videosLength === 'number' ? p.videosLength : 0,
      thumbnailUrl: p.thumbnailPath ? `https://${host}${p.thumbnailPath}` : '',
      updatedAt: p.updatedAt ?? new Date(0).toISOString(),
      url: p.url ?? `https://${host}/w/p/${id}`,
    };
  });
}

export function formatCompactCount(n: number): string {
  return new Intl.NumberFormat(undefined, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(n);
}
