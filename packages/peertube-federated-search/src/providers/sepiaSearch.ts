import { resolveCategoryId } from '../categories';
import { DEFAULT_SEPIA_SEARCH_URL, normalizeInstanceHost } from '../defaults';
import {
  computeTrendingScore,
  dateWindowToStartIso,
  dedupeVideosByUuid,
  diversifyByChannel,
  durationBucketToRange,
  mapSortToPeerTube,
  normalizePeerTubeVideo,
  rankByRelevance,
} from '../normalize';
import type {
  AdapterRuntimeOptions,
  NormalizedVideo,
  ProviderCapabilities,
  RawPeerTubeListResponse,
  SearchPage,
  SearchProvider,
  SearchQuery,
} from '../types';

export interface SepiaSearchProviderOptions extends AdapterRuntimeOptions {
  /** Base URL of the Sepia Search (or compatible `search-index`) server. */
  baseUrl?: string;
  id?: string;
  label?: string;
}

export const SEPIA_CAPABILITIES: ProviderCapabilities = {
  supportedSorts: ['relevance', 'trending', 'newest', 'oldest', 'views', 'likes'],
  supportsEmptyBrowse: true,
  supportsCategoryFilter: true,
  supportsLanguageFilter: true,
  supportsInstanceFilter: true,
  supportsDurationFilter: true,
  supportsDateFilter: true,
  supportsLiveFilter: true,
  supportsNsfwFilter: true,
  supportsCaptionsFilter: false,
  maxPageSize: 100,
};

function isTransientNetworkError(err: unknown): boolean {
  return err instanceof TypeError;
}

async function fetchJsonWithRetry(
  fetchFn: typeof fetch,
  url: string,
  signal?: AbortSignal,
  timeoutMs = 8_000,
): Promise<RawPeerTubeListResponse> {
  const attempt = async (): Promise<RawPeerTubeListResponse> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const res = await fetchFn(url, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`Sepia Search API error: ${res.status} ${res.statusText}`);
      }
      return (await res.json()) as RawPeerTubeListResponse;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onExternalAbort);
    }
  };

  try {
    return await attempt();
  } catch (err) {
    if (signal?.aborted || !isTransientNetworkError(err)) {
      throw err;
    }
    return attempt();
  }
}

/**
 * Creates a `SearchProvider` backed by Sepia Search (AGPLv3) or any self-hosted
 * PeerTube `search-index` endpoint exposing `GET /api/v1/search/videos`.
 */
export function createSepiaSearchProvider(
  options: SepiaSearchProviderOptions = {},
): SearchProvider {
  const baseUrl = (options.baseUrl ?? DEFAULT_SEPIA_SEARCH_URL).replace(/\/+$/, '');
  const fetchFn = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const nowFn = options.now ?? (() => Date.now());
  const timeoutMs = options.timeoutMs ?? 8_000;

  return {
    id: options.id ?? 'sepiasearch',
    label: options.label ?? 'Sepia Search',
    isOpenSource: true,
    capabilities: SEPIA_CAPABILITIES,

    async search(query: SearchQuery): Promise<SearchPage> {
      const page = Math.max(1, query.page ?? 1);
      const size = Math.max(1, Math.min(SEPIA_CAPABILITIES.maxPageSize, query.size ?? 24));
      const start = (page - 1) * size;
      const searchText = query.q?.trim() ?? '';
      const hasQuery = searchText.length > 0;
      const effectiveSort = query.sort ?? (hasQuery ? 'relevance' : 'trending');
      const nowMs = nowFn();
      const targetLang = query.language ? query.language.toLowerCase() : '';
      const categoryId = resolveCategoryId(query.category);
      const host = query.instance ? normalizeInstanceHost(query.instance) : '';
      const { durationMin, durationMax } = durationBucketToRange(query.duration);
      const explicitStartDate = dateWindowToStartIso(query.date, nowMs);

      const buildUrl = (
        sortParam: string,
        count: number,
        startOffset: number,
        startDateOverride?: string,
      ): string => {
        const url = new URL(`${baseUrl}/api/v1/search/videos`);
        if (hasQuery) {
          url.searchParams.set('search', searchText);
        }
        url.searchParams.set('start', String(startOffset));
        url.searchParams.set('count', String(count));
        url.searchParams.set('sort', sortParam);

        if (categoryId !== null) {
          url.searchParams.set('categoryOneOf', String(categoryId));
        }
        if (targetLang) {
          url.searchParams.set('languageOneOf', targetLang);
        }
        if (host) {
          url.searchParams.set('host', host);
        }
        if (durationMin !== undefined) {
          url.searchParams.set('durationMin', String(durationMin));
        }
        if (durationMax !== undefined) {
          url.searchParams.set('durationMax', String(durationMax));
        }
        if (startDateOverride) {
          url.searchParams.set('startDate', startDateOverride);
        }
        if (query.includeLive === false) {
          url.searchParams.set('isLive', 'false');
        }
        url.searchParams.set('nsfw', query.includeNsfw ? 'true' : 'false');
        return url.toString();
      };

      // Enforce language/live filters strictly because Sepia Search occasionally
      // leaks `zxx` / `null` language entries even when `languageOneOf` is passed.
      const matchesStrictFilters = (video: NormalizedVideo): boolean => {
        if (targetLang && video.language !== targetLang) return false;
        if (query.includeLive === false && video.isLive) return false;
        if (!query.includeNsfw && video.nsfw) return false;
        return true;
      };

      const fetchCount = targetLang
        ? Math.min(SEPIA_CAPABILITIES.maxPageSize, Math.ceil(size * 1.5))
        : size;

      // On empty-query `trending` browsing, Sepia Search's `-trending` only ranks
      // videos with a non-null `hotScore`, which drops top high-view/like videos
      // (especially under `date` filters). Blending `-views` + `-trending` fixes that.
      const blendTrendingBrowse = !hasQuery && effectiveSort === 'trending';

      if (blendTrendingBrowse) {
        const recentWindowForViews =
          explicitStartDate ?? new Date(nowMs - 90 * 86_400_000).toISOString();

        const settled = await Promise.allSettled([
          fetchJsonWithRetry(
            fetchFn,
            buildUrl('-views', fetchCount, start, recentWindowForViews),
            query.signal,
            timeoutMs,
          ),
          fetchJsonWithRetry(
            fetchFn,
            buildUrl('-trending', fetchCount, start, explicitStartDate),
            query.signal,
            timeoutMs,
          ),
        ]);

        const fulfilled = settled.filter(
          (r): r is PromiseFulfilledResult<RawPeerTubeListResponse> =>
            r.status === 'fulfilled',
        );

        if (fulfilled.length === 0) {
          if (query.signal?.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          const firstErr = settled.find((r) => r.status === 'rejected');
          throw firstErr && firstErr.status === 'rejected'
            ? firstErr.reason
            : new Error('Sepia Search API error: failed to fetch trending results');
        }

        const collected: NormalizedVideo[] = [];
        let total = 0;

        for (const res of fulfilled) {
          if (typeof res.value.total === 'number') {
            total = Math.max(total, res.value.total);
          }
          for (const raw of res.value.data ?? []) {
            const video = normalizePeerTubeVideo(raw, 'sepiasearch');
            if (!video.id) continue;
            if (!matchesStrictFilters(video)) continue;
            collected.push(video);
          }
        }

        const merged = dedupeVideosByUuid(collected);
        merged.sort((a, b) => computeTrendingScore(b, nowMs) - computeTrendingScore(a, nowMs));
        const ranked = host ? merged : diversifyByChannel(merged, 2);
        const videos = ranked.slice(0, size);

        return {
          videos,
          total: total || videos.length,
          page,
          size,
          hasMore: start + videos.length < (total || videos.length),
          providerId: options.id ?? 'sepiasearch',
        };
      }

      const data = await fetchJsonWithRetry(
        fetchFn,
        buildUrl(mapSortToPeerTube(effectiveSort, hasQuery), fetchCount, start, explicitStartDate),
        query.signal,
        timeoutMs,
      );

      const deduped = dedupeVideosByUuid(
        (data.data ?? [])
          .map((raw) => normalizePeerTubeVideo(raw, 'sepiasearch'))
          .filter(matchesStrictFilters),
      );
      const items = (
        hasQuery && effectiveSort === 'relevance'
          ? rankByRelevance(deduped, searchText)
          : deduped
      ).slice(0, size);
      const total = typeof data.total === 'number' ? data.total : items.length;

      return {
        videos: items,
        total,
        page,
        size,
        hasMore: start + items.length < total,
        providerId: options.id ?? 'sepiasearch',
      };
    },
  };
}
