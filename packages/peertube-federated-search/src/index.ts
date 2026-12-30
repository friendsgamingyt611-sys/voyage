import { createMemoryCache, createVideoEnricher, type VideoEnricherOptions } from './enrich';
import type { CacheAdapter, SearchPage, SearchProvider, SearchQuery } from './types';

export * from './types';
export * from './categories';
export * from './defaults';
export * from './normalize';
export * from './enrich';
export * from './url';
export * from './streams';
export { createSepiaSearchProvider, SEPIA_CAPABILITIES } from './providers/sepiaSearch';
export type { SepiaSearchProviderOptions } from './providers/sepiaSearch';
export {
  createPeerTubeInstanceProvider,
  PEERTUBE_INSTANCE_CAPABILITIES,
} from './providers/peertubeInstance';
export type { PeerTubeInstanceProviderOptions } from './providers/peertubeInstance';
export {
  createDirectFederationProvider,
  DIRECT_FEDERATION_CAPABILITIES,
} from './providers/directFederation';
export type { DirectFederationProviderOptions } from './providers/directFederation';

export interface SearchClientOptions {
  /** Primary provider used for keyword search (and browse when `browseProvider` is unset). */
  searchProvider: SearchProvider;
  /** Optional provider used specifically for empty-query browsing (e.g. Direct Federation). */
  browseProvider?: SearchProvider;
  /** Optional cache for query responses. Defaults to an in-memory map. */
  searchCache?: CacheAdapter<{ data: SearchPage; at: number }>;
  /** TTL for cached query responses in milliseconds. Defaults to 60s. */
  searchCacheTtlMs?: number;
  /** Options forwarded to the origin-instance video enricher. */
  enricher?: VideoEnricherOptions;
  /** Custom clock for deterministic testing. */
  now?: () => number;
}

export interface SearchClient {
  search(query: SearchQuery, options?: { cacheKey?: string; bypassCache?: boolean }): Promise<SearchPage>;
  resolveProvider(query: Pick<SearchQuery, 'q'>): SearchProvider;
  enrichVideo: ReturnType<typeof createVideoEnricher>['enrich'];
  fetchVideoDetails: ReturnType<typeof createVideoEnricher>['fetchDetails'];
}

const DEFAULT_SEARCH_CACHE_TTL_MS = 60_000;

export function buildDefaultCacheKey(providerId: string, query: SearchQuery): string {
  const entries: Array<[string, string]> = [
    ['provider', providerId],
    ['q', (query.q ?? '').trim()],
    ['sort', query.sort ?? ''],
    ['cat', query.category ?? ''],
    ['lang', query.language ?? ''],
    ['inst', query.instance ?? ''],
    ['dur', query.duration ?? ''],
    ['date', query.date ?? ''],
    ['live', String(query.includeLive ?? true)],
    ['nsfw', String(query.includeNsfw ?? false)],
    ['page', String(query.page ?? 1)],
    ['size', String(query.size ?? 24)],
  ];
  return entries.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
}

/**
 * Creates a unified, framework-agnostic PeerTube search client that routes
 * browsing vs keyword queries to the configured providers, caches responses,
 * and exposes lazy origin-instance enrichment.
 */
export function createSearchClient(options: SearchClientOptions): SearchClient {
  const nowFn = options.now ?? (() => Date.now());
  const ttlMs = options.searchCacheTtlMs ?? DEFAULT_SEARCH_CACHE_TTL_MS;
  const searchCache =
    options.searchCache ?? createMemoryCache<{ data: SearchPage; at: number }>();
  const enricher = createVideoEnricher(options.enricher);

  function resolveProvider(query: Pick<SearchQuery, 'q'>): SearchProvider {
    const hasQuery = Boolean(query.q && query.q.trim().length > 0);
    if (!hasQuery && options.browseProvider) {
      return options.browseProvider;
    }
    return options.searchProvider;
  }

  async function search(
    query: SearchQuery,
    callOpts?: { cacheKey?: string; bypassCache?: boolean },
  ): Promise<SearchPage> {
    const provider = resolveProvider(query);
    const cacheKey = callOpts?.cacheKey
      ? `${provider.id}|${callOpts.cacheKey}`
      : buildDefaultCacheKey(provider.id, query);

    if (!callOpts?.bypassCache) {
      const hit = searchCache.get(cacheKey);
      if (hit && nowFn() - hit.at < ttlMs) {
        return hit.data;
      }
    }

    const result = await provider.search(query);
    searchCache.set(cacheKey, { data: result, at: nowFn() }, ttlMs);
    return result;
  }

  return {
    search,
    resolveProvider,
    enrichVideo: enricher.enrich,
    fetchVideoDetails: enricher.fetchDetails,
  };
}
