import { resolveCategoryId } from '../categories';
import { DEFAULT_FEDERATION_INSTANCES, normalizeInstanceHost } from '../defaults';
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
  SortOption,
} from '../types';

export interface DirectFederationProviderOptions extends AdapterRuntimeOptions {
  /** PeerTube hostnames to query directly and merge client-side. */
  instances?: readonly string[];
  /** Query only local videos per instance to minimize federated duplicates. Defaults to `true`. */
  localOnly?: boolean;
  id?: string;
  label?: string;
}

export const DIRECT_FEDERATION_CAPABILITIES: ProviderCapabilities = {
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

function interleaveRoundRobin(groups: NormalizedVideo[][]): NormalizedVideo[] {
  const out: NormalizedVideo[] = [];
  const maxLen = groups.reduce((m, g) => Math.max(m, g.length), 0);
  for (let i = 0; i < maxLen; i++) {
    for (const group of groups) {
      if (i < group.length) {
        out.push(group[i]);
      }
    }
  }
  return out;
}

function mergeAndSort(
  groups: NormalizedVideo[][],
  sort: SortOption,
  nowMs: number,
): NormalizedVideo[] {
  const flat = sort === 'relevance' ? interleaveRoundRobin(groups) : groups.flat();
  const deduped = dedupeVideosByUuid(flat);

  if (sort === 'relevance') {
    return deduped;
  }
  if (sort === 'newest') {
    deduped.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  } else if (sort === 'oldest') {
    deduped.sort((a, b) => Date.parse(a.publishedAt) - Date.parse(b.publishedAt));
  } else if (sort === 'views') {
    deduped.sort((a, b) => b.views - a.views);
  } else if (sort === 'likes') {
    deduped.sort((a, b) => (b.likes ?? 0) - (a.likes ?? 0));
  } else {
    deduped.sort((a, b) => computeTrendingScore(b, nowMs) - computeTrendingScore(a, nowMs));
  }

  return deduped;
}

/**
 * Creates a `SearchProvider` that queries multiple public PeerTube instances directly
 * via `/api/v1/videos` (or `/api/v1/search/videos` when `q` is provided), deduplicates,
 * and merges results client-side with zero dependency on any third-party indexer.
 */
export function createDirectFederationProvider(
  options: DirectFederationProviderOptions = {},
): SearchProvider {
  const fetchFn = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const nowFn = options.now ?? (() => Date.now());
  const timeoutMs = options.timeoutMs ?? 8_000;
  const localOnly = options.localOnly ?? true;

  const baseInstances = (options.instances?.length ? options.instances : DEFAULT_FEDERATION_INSTANCES)
    .map(normalizeInstanceHost)
    .filter(Boolean);

  return {
    id: options.id ?? 'federation',
    label: options.label ?? 'Direct Federation',
    isOpenSource: true,
    capabilities: DIRECT_FEDERATION_CAPABILITIES,

    async search(query: SearchQuery): Promise<SearchPage> {
      const page = Math.max(1, query.page ?? 1);
      const size = Math.max(
        1,
        Math.min(DIRECT_FEDERATION_CAPABILITIES.maxPageSize, query.size ?? 24),
      );
      const searchText = query.q?.trim() ?? '';
      const hasQuery = searchText.length > 0;
      const effectiveSort: SortOption = query.sort ?? (hasQuery ? 'relevance' : 'trending');

      const requestedHost = query.instance ? normalizeInstanceHost(query.instance) : '';
      const targets = requestedHost ? [requestedHost] : baseInstances;

      if (targets.length === 0) {
        return {
          videos: [],
          total: 0,
          page,
          size,
          hasMore: false,
          providerId: options.id ?? 'federation',
          warnings: ['No PeerTube instances configured for Direct Federation.'],
        };
      }

      const perInstanceCount = Math.max(
        4,
        Math.min(50, Math.ceil((page * size) / targets.length) + 4),
      );

      const categoryId = resolveCategoryId(query.category);
      const { durationMin, durationMax } = durationBucketToRange(query.duration);
      const startDate = dateWindowToStartIso(query.date, nowFn());

      const fetchOne = async (host: string): Promise<{ videos: NormalizedVideo[]; total: number }> => {
        const endpoint = hasQuery ? '/api/v1/search/videos' : '/api/v1/videos';
        const url = new URL(`https://${host}${endpoint}`);

        if (hasQuery) {
          url.searchParams.set('search', searchText);
        } else if (localOnly) {
          url.searchParams.set('isLocal', 'true');
        }

        url.searchParams.set('start', '0');
        url.searchParams.set('count', String(perInstanceCount));
        url.searchParams.set('sort', mapSortToPeerTube(effectiveSort, hasQuery));

        if (categoryId !== null) {
          url.searchParams.set('categoryOneOf', String(categoryId));
        }
        if (query.language) {
          url.searchParams.set('languageOneOf', query.language.toLowerCase());
        }
        if (durationMin !== undefined) {
          url.searchParams.set('durationMin', String(durationMin));
        }
        if (durationMax !== undefined) {
          url.searchParams.set('durationMax', String(durationMax));
        }
        if (startDate) {
          url.searchParams.set('startDate', startDate);
        }
        if (query.includeLive === false) {
          url.searchParams.set('isLive', 'false');
        }
        url.searchParams.set('nsfw', query.includeNsfw ? 'true' : 'false');

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        const onExternalAbort = () => controller.abort();
        query.signal?.addEventListener('abort', onExternalAbort, { once: true });

        try {
          const res = await fetchFn(url.toString(), { signal: controller.signal });
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          const data = (await res.json()) as RawPeerTubeListResponse;
          const videos = (data.data ?? []).map((raw) =>
            normalizePeerTubeVideo(raw, 'federation', host, {
              listTruncated: !hasQuery,
            }),
          );
          return {
            videos,
            total: typeof data.total === 'number' ? data.total : videos.length,
          };
        } finally {
          clearTimeout(timer);
          query.signal?.removeEventListener('abort', onExternalAbort);
        }
      };

      const settled = await Promise.allSettled(targets.map((host) => fetchOne(host)));
      const groups: NormalizedVideo[][] = [];
      const warnings: string[] = [];
      let totalEstimate = 0;

      settled.forEach((result, idx) => {
        if (result.status === 'fulfilled') {
          groups.push(result.value.videos);
          totalEstimate += result.value.total;
        } else {
          warnings.push(`${targets[idx]} unavailable`);
        }
      });

      if (groups.length === 0) {
        if (query.signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        throw new Error(
          `Direct Federation failed: all ${targets.length} instance(s) were unreachable.`,
        );
      }

      const ranked = mergeAndSort(groups, effectiveSort, nowFn());
      const merged =
        hasQuery && effectiveSort === 'relevance'
          ? rankByRelevance(ranked, searchText)
          : !hasQuery && effectiveSort === 'trending' && !requestedHost
            ? diversifyByChannel(ranked, 2)
            : ranked;
      const startIndex = (page - 1) * size;
      const slice = merged.slice(startIndex, startIndex + size);

      return {
        videos: slice,
        total: totalEstimate,
        page,
        size,
        hasMore: startIndex + slice.length < totalEstimate,
        providerId: options.id ?? 'federation',
        warnings: warnings.length > 0 ? warnings : undefined,
      };
    },
  };
}
