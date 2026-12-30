import { normalizePeerTubeVideo } from './normalize';
import type {
  AdapterRuntimeOptions,
  CacheAdapter,
  NormalizedVideo,
  RawPeerTubeVideo,
} from './types.ts';

export interface VideoDetailsPatch {
  description?: string;
  descriptionTruncated?: boolean;
  tags?: string[];
  likes?: number | null;
  dislikes?: number | null;
  comments?: number | null;
  views?: number;
  captionLanguages?: string[];
  category?: string;
  categoryId?: number | null;
  licence?: string;
  fetchedAt: number;
}

export interface VideoEnricherOptions extends AdapterRuntimeOptions {
  cache?: CacheAdapter<VideoDetailsPatch>;
  freshMs?: number;
  staleMs?: number;
  negativeTtlMs?: number;
  rateWindowMs?: number;
  rateMaxPerWindow?: number;
  includeCaptions?: boolean;
}

export interface VideoEnricher {
  fetchDetails(
    instance: string,
    videoId: string,
    signal?: AbortSignal,
  ): Promise<VideoDetailsPatch | null>;
  enrich(
    video: NormalizedVideo,
    signal?: AbortSignal,
  ): Promise<NormalizedVideo>;
}

const DEFAULT_FRESH_MS = 10 * 60 * 1000; // 10 min
const DEFAULT_STALE_MS = 24 * 60 * 60 * 1000; // 24 h
const DEFAULT_NEGATIVE_TTL_MS = 5 * 60 * 1000; // 5 min
const DEFAULT_TIMEOUT_MS = 5_000;
const DEFAULT_RATE_WINDOW_MS = 10_000;
const DEFAULT_RATE_MAX = 10;

interface RawCaptionItem {
  language?: { id?: string | null } | string | null;
}

export function createMemoryCache<T = unknown>(): CacheAdapter<T> {
  const store = new Map<string, T>();
  return {
    get: (key) => store.get(key) ?? null,
    set: (key, value) => {
      store.set(key, value);
    },
    delete: (key) => {
      store.delete(key);
    },
  };
}

/**
 * Creates a reusable origin-instance video enricher that fetches authoritative
 * full descriptions, tags, likes, comment counts, and optional captions from
 * `https://{instance}/api/v1/videos/{uuid}`.
 *
 * Includes per-instance rate limiting, in-flight deduplication, negative caching,
 * and stale-while-revalidate support via any injected `CacheAdapter`.
 */
export function createVideoEnricher(options: VideoEnricherOptions = {}): VideoEnricher {
  const fetchFn = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const nowFn = options.now ?? (() => Date.now());
  const cache = options.cache ?? createMemoryCache<VideoDetailsPatch>();
  const freshMs = options.freshMs ?? DEFAULT_FRESH_MS;
  const staleMs = options.staleMs ?? DEFAULT_STALE_MS;
  const negativeTtlMs = options.negativeTtlMs ?? DEFAULT_NEGATIVE_TTL_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const rateWindowMs = options.rateWindowMs ?? DEFAULT_RATE_WINDOW_MS;
  const rateMax = options.rateMaxPerWindow ?? DEFAULT_RATE_MAX;
  const includeCaptions = options.includeCaptions ?? false;

  const inFlight = new Map<string, Promise<VideoDetailsPatch | null>>();
  const negativeCache = new Map<string, number>();
  const instanceTimestamps = new Map<string, number[]>();

  async function waitForRateLimit(instance: string): Promise<void> {
    const now = nowFn();
    const stamps = (instanceTimestamps.get(instance) ?? []).filter(
      (t) => now - t < rateWindowMs,
    );
    if (stamps.length >= rateMax) {
      const waitMs = Math.max(0, rateWindowMs - (now - stamps[0]) + 50);
      await new Promise((r) => setTimeout(r, waitMs));
    }
    const updated = (instanceTimestamps.get(instance) ?? []).filter(
      (t) => nowFn() - t < rateWindowMs,
    );
    updated.push(nowFn());
    instanceTimestamps.set(instance, updated);
  }

  async function fetchFromOrigin(
    instance: string,
    videoId: string,
    externalSignal?: AbortSignal,
  ): Promise<VideoDetailsPatch | null> {
    const key = `${instance}:${videoId}`;
    const existing = inFlight.get(key);
    if (existing) return existing;

    const promise = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const onExternalAbort = () => controller.abort();
      externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

      try {
        await waitForRateLimit(instance);
        const encodedId = encodeURIComponent(videoId);
        const res = await fetchFn(
          `https://${instance}/api/v1/videos/${encodedId}`,
          { signal: controller.signal },
        );
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const raw = (await res.json()) as RawPeerTubeVideo;
        const normalized = normalizePeerTubeVideo(raw, 'instance', instance);

        let captionLanguages = normalized.captionLanguages;
        if (includeCaptions) {
          try {
            const capRes = await fetchFn(
              `https://${instance}/api/v1/videos/${encodedId}/captions`,
              { signal: controller.signal },
            );
            if (capRes.ok) {
              const capJson = (await capRes.json()) as { data?: RawCaptionItem[] };
              captionLanguages = (capJson.data ?? [])
                .map((c) => (typeof c.language === 'string' ? c.language : c.language?.id ?? ''))
                .filter(Boolean)
                .map((c) => c.toLowerCase());
            }
          } catch {
            // Captions are optional; ignore per-video caption fetch failures
          }
        }

        const patch: VideoDetailsPatch = {
          description: normalized.description,
          descriptionTruncated: false,
          tags: normalized.tags,
          likes: normalized.likes,
          dislikes: normalized.dislikes,
          comments: normalized.comments,
          views: normalized.views,
          captionLanguages,
          category: normalized.category || undefined,
          categoryId: normalized.categoryId,
          licence: normalized.licence,
          fetchedAt: nowFn(),
        };

        cache.set(key, patch, staleMs);
        negativeCache.delete(key);
        return patch;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError' && externalSignal?.aborted) {
          return null;
        }
        negativeCache.set(key, nowFn());
        return null;
      } finally {
        clearTimeout(timer);
        externalSignal?.removeEventListener('abort', onExternalAbort);
        inFlight.delete(key);
      }
    })();

    inFlight.set(key, promise);
    return promise;
  }

  async function fetchDetails(
    instance: string,
    videoId: string,
    signal?: AbortSignal,
  ): Promise<VideoDetailsPatch | null> {
    if (!instance || !videoId) return null;
    const key = `${instance}:${videoId}`;
    const now = nowFn();

    const negAt = negativeCache.get(key);
    if (negAt !== undefined && now - negAt < negativeTtlMs) {
      return cache.get(key) ?? null;
    }

    const cached = cache.get(key);
    if (cached) {
      const age = now - cached.fetchedAt;
      if (age < freshMs) {
        return cached;
      }
      if (age < staleMs) {
        void fetchFromOrigin(instance, videoId);
        return cached;
      }
    }

    return fetchFromOrigin(instance, videoId, signal);
  }

  async function enrich(
    video: NormalizedVideo,
    signal?: AbortSignal,
  ): Promise<NormalizedVideo> {
    const patch = await fetchDetails(video.instance, video.id, signal);
    if (!patch) return video;

    return {
      ...video,
      description:
        patch.description && patch.description.length >= video.description.length
          ? patch.description
          : video.description,
      descriptionTruncated: false,
      tags: patch.tags && patch.tags.length > 0 ? patch.tags : video.tags,
      likes: patch.likes !== undefined && patch.likes !== null ? patch.likes : video.likes,
      dislikes: patch.dislikes !== undefined ? patch.dislikes : video.dislikes,
      comments:
        patch.comments !== undefined && patch.comments !== null
          ? patch.comments
          : video.comments,
      views: typeof patch.views === 'number' ? Math.max(patch.views, video.views) : video.views,
      captionLanguages: patch.captionLanguages ?? video.captionLanguages,
      category: patch.category || video.category,
      categoryId: patch.categoryId ?? video.categoryId,
      licence: patch.licence ?? video.licence,
      enriched: true,
    };
  }

  return { fetchDetails, enrich };
}
