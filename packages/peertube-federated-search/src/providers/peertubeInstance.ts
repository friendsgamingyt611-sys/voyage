import { resolveCategoryId } from '../categories';
import { normalizeInstanceHost } from '../defaults';
import {
  dateWindowToStartIso,
  durationBucketToRange,
  mapSortToPeerTube,
  normalizePeerTubeVideo,
  rankByRelevance,
} from '../normalize';
import type {
  AdapterRuntimeOptions,
  ProviderCapabilities,
  RawPeerTubeListResponse,
  SearchPage,
  SearchProvider,
  SearchQuery,
} from '../types';

export interface PeerTubeInstanceProviderOptions extends AdapterRuntimeOptions {
  /** Base URL (e.g. `https://tilvids.com`) or hostname (e.g. `tilvids.com`). */
  baseUrl: string;
  /** Restrict `/api/v1/videos` empty-query browsing to videos local to this instance. */
  localOnly?: boolean;
  id?: string;
  label?: string;
}

export const PEERTUBE_INSTANCE_CAPABILITIES: ProviderCapabilities = {
  supportedSorts: ['relevance', 'trending', 'newest', 'oldest', 'views', 'likes'],
  supportsEmptyBrowse: true,
  supportsCategoryFilter: true,
  supportsLanguageFilter: true,
  supportsInstanceFilter: false,
  supportsDurationFilter: true,
  supportsDateFilter: true,
  supportsLiveFilter: true,
  supportsNsfwFilter: true,
  supportsCaptionsFilter: false,
  maxPageSize: 100,
};

function toBaseUrl(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

/**
 * Creates a `SearchProvider` targeting a single PeerTube instance's native REST API
 * (`/api/v1/search/videos` for queries, `/api/v1/videos` for browsing).
 * Also works with self-hosted global-search PeerTube instances or Sepia-compatible proxies.
 */
export function createPeerTubeInstanceProvider(
  options: PeerTubeInstanceProviderOptions,
): SearchProvider {
  const baseUrl = toBaseUrl(options.baseUrl);
  const host = normalizeInstanceHost(baseUrl);
  const fetchFn = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const nowFn = options.now ?? (() => Date.now());
  const timeoutMs = options.timeoutMs ?? 6_000;
  const providerId = options.id ?? `instance:${host}`;

  return {
    id: providerId,
    label: options.label ?? host,
    isOpenSource: true,
    capabilities: PEERTUBE_INSTANCE_CAPABILITIES,

    async search(query: SearchQuery): Promise<SearchPage> {
      const page = Math.max(1, query.page ?? 1);
      const size = Math.max(
        1,
        Math.min(PEERTUBE_INSTANCE_CAPABILITIES.maxPageSize, query.size ?? 24),
      );
      const start = (page - 1) * size;
      const searchText = query.q?.trim() ?? '';
      const hasQuery = searchText.length > 0;

      const endpoint = hasQuery ? '/api/v1/search/videos' : '/api/v1/videos';
      const url = new URL(`${baseUrl}${endpoint}`);

      if (hasQuery) {
        url.searchParams.set('search', searchText);
      } else if (options.localOnly) {
        url.searchParams.set('isLocal', 'true');
      }

      url.searchParams.set('start', String(start));
      url.searchParams.set('count', String(size));
      const effectiveSort = query.sort ?? (hasQuery ? 'relevance' : 'trending');
      url.searchParams.set('sort', mapSortToPeerTube(effectiveSort, hasQuery));

      const categoryId = resolveCategoryId(query.category);
      if (categoryId !== null) {
        url.searchParams.set('categoryOneOf', String(categoryId));
      }
      if (query.language) {
        url.searchParams.set('languageOneOf', query.language.toLowerCase());
      }
      const { durationMin, durationMax } = durationBucketToRange(query.duration);
      if (durationMin !== undefined) {
        url.searchParams.set('durationMin', String(durationMin));
      }
      if (durationMax !== undefined) {
        url.searchParams.set('durationMax', String(durationMax));
      }
      const startDate = dateWindowToStartIso(query.date, nowFn());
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
          throw new Error(`PeerTube API error (${host}): ${res.status} ${res.statusText}`);
        }
        const data = (await res.json()) as RawPeerTubeListResponse;
        const rawItems = (data.data ?? []).map((raw) =>
          normalizePeerTubeVideo(raw, 'instance', host, {
            listTruncated: !hasQuery,
          }),
        );
        const items =
          hasQuery && effectiveSort === 'relevance'
            ? rankByRelevance(rawItems, searchText)
            : rawItems;
        const total = typeof data.total === 'number' ? data.total : items.length;

        return {
          videos: items,
          total,
          page,
          size,
          hasMore: start + items.length < total,
          providerId,
        };
      } finally {
        clearTimeout(timer);
        query.signal?.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}
