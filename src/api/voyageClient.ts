import {
  buildPeerTubeEmbedUrl,
  createDirectFederationProvider,
  createSearchClient,
  createSepiaSearchProvider,
  createPeerTubeInstanceProvider,
  isLikelyUrl,
  parsePeerTubeVideoUrl,
  resolvePeerTubeVideoByUrl,
  type NormalizedVideo,
  type ParsedPeerTubeVideoUrl,
  type ProviderCapabilities,
  type SearchClient,
  type SearchPage,
  type SearchQuery,
  type VideoDetailsPatch,
} from 'peertube-federated-search';

export { isLikelyUrl, parsePeerTubeVideoUrl, resolvePeerTubeVideoByUrl };
export type { ParsedPeerTubeVideoUrl };
import { createPeerSeekProvider } from 'peertube-federated-search/peerseek';
import { createLocalStorageLruCache } from '../cache/localStorageCache';
import type { VoyageSettings } from '../settings';

/**
 * Alias kept local to Voyage so UI components consume the normalized video type
 * produced by the standalone `peertube-federated-search` package.
 */
export type VideoItem = NormalizedVideo;

const videoDetailsCache = createLocalStorageLruCache<VideoDetailsPatch>({
  prefix: 'voyage:v1:video:',
  maxEntries: 200,
});

const SEARCH_CACHE_TTL_MS = 60_000;

interface CacheEntry {
  data: SearchPage;
  at: number;
  fingerprint?: string;
}

const searchMemoryCache = new Map<string, CacheEntry>();

const clientCacheAdapter = {
  get: (key: string) => searchMemoryCache.get(key) ?? null,
  set: (key: string, value: CacheEntry) => {
    searchMemoryCache.set(key, value);
  },
  delete: (key: string) => {
    searchMemoryCache.delete(key);
  },
};

export function settingsSignature(s: VoyageSettings): string {
  return JSON.stringify({
    backend: s.backend,
    directFed: s.useDirectFederationBrowse,
    directFedSearch: s.useDirectFederationSearch,
    searchMode: s.adapterSearchMode,
    customUrl: s.customEndpointUrl.trim().replace(/\/+$/, '').toLowerCase(),
    instances: [...s.federationInstances].map((h) => h.trim().toLowerCase()).sort(),
  });
}

function buildStrictSearchFingerprint(
  settings: VoyageSettings,
  providerId: string,
  query: SearchQuery,
  extraKey?: string,
): string {
  return JSON.stringify({
    settings: settingsSignature(settings),
    provider: providerId,
    q: (query.q ?? '').trim(),
    sort: query.sort ?? '',
    category: query.category ?? '',
    language: query.language ?? '',
    subtitleLanguage: query.subtitleLanguage ?? '',
    instance: (query.instance ?? '').trim().toLowerCase(),
    duration: query.duration ?? '',
    date: query.date ?? '',
    includeLive: Boolean(query.includeLive ?? true),
    includeNsfw: Boolean(query.includeNsfw ?? false),
    page: query.page ?? 1,
    size: query.size ?? 24,
    extra: extraKey ?? '',
  });
}

let cachedSig = '';
let cachedClient: SearchClient | null = null;

/**
 * Returns (and memoizes) a configured `SearchClient` instance matching the
 * user's current Voyage settings.
 */
export function getVoyageClient(settings: VoyageSettings): SearchClient {
  const sig = settingsSignature(settings);
  if (cachedClient && cachedSig === sig) {
    return cachedClient;
  }

  let client: SearchClient;
  if (settings.backend === 'peerseek') {
    client = createSearchClient({
      searchProvider: createPeerSeekProvider(),
      searchCache: clientCacheAdapter,
      enricher: {
        cache: videoDetailsCache,
        includeCaptions: false,
      },
    });
  } else {
    const federationProvider =
      settings.useDirectFederationBrowse || settings.useDirectFederationSearch
        ? createDirectFederationProvider({
            instances: settings.federationInstances,
            localOnly: true,
          })
        : undefined;

    const useCustom =
      settings.adapterSearchMode === 'custom' && settings.customEndpointUrl.trim().length > 0;
    const searchProvider =
      settings.useDirectFederationSearch && federationProvider
        ? federationProvider
        : useCustom
          ? createPeerTubeInstanceProvider({
              baseUrl: settings.customEndpointUrl.trim(),
              id: `custom:${settings.customEndpointUrl.trim()}`,
              label: settings.customEndpointUrl.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, ''),
            })
          : createSepiaSearchProvider();

    const browseProvider = settings.useDirectFederationBrowse
      ? federationProvider
      : undefined;

    client = createSearchClient({
      searchProvider,
      browseProvider,
      searchCache: clientCacheAdapter,
      enricher: {
        cache: videoDetailsCache,
        includeCaptions: false,
      },
    });
  }

  cachedSig = sig;
  cachedClient = client;
  return client;
}

export function getActiveCapabilities(
  settings: VoyageSettings,
  query: string,
): ProviderCapabilities {
  const client = getVoyageClient(settings);
  return client.resolveProvider({ q: query }).capabilities;
}

export async function searchVideos(
  settings: VoyageSettings,
  query: SearchQuery,
  options?: { cacheKey?: string; bypassCache?: boolean },
): Promise<SearchPage> {
  const client = getVoyageClient(settings);
  const providerId = client.resolveProvider({ q: query.q }).id;
  const fingerprint = buildStrictSearchFingerprint(
    settings,
    providerId,
    query,
    options?.cacheKey,
  );

  // Strict retrieval check: only serve a cached page when backend settings,
  // provider, every filter/sort param, page, and size match identically.
  if (!options?.bypassCache) {
    const cached = searchMemoryCache.get(fingerprint);
    if (
      cached &&
      cached.fingerprint === fingerprint &&
      Date.now() - cached.at < SEARCH_CACHE_TTL_MS
    ) {
      return cached.data;
    }
  }

  const page = await client.search(query, {
    cacheKey: fingerprint,
    bypassCache: true,
  });

  searchMemoryCache.set(fingerprint, {
    data: page,
    at: Date.now(),
    fingerprint,
  });

  return page;
}

export function clearSearchCache(): void {
  searchMemoryCache.clear();
}

export function getEmbedUrl(
  video: Pick<VideoItem, 'instance' | 'id' | 'shortUUID' | 'embedPath'>,
): string {
  return buildPeerTubeEmbedUrl(video);
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatViews(views: number): string {
  if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1)}M views`;
  if (views >= 1_000) return `${(views / 1_000).toFixed(1)}K views`;
  return `${views} views`;
}

/**
 * Formats one or more observed PeerTube hostnames for a video card:
 * - 1 host: `tilvids.com`
 * - 2 hosts: `p.eertu.be · peertube.be`
 * - 3+ hosts: `p.eertu.be · +2` (full list available in `title`)
 */
export function formatInstancesLabel(
  video: Pick<VideoItem, 'instance' | 'instances'>,
): { text: string; title: string } {
  const hosts = Array.from(
    new Set(
      video.instances && video.instances.length > 0
        ? video.instances
        : video.instance
          ? [video.instance]
          : [],
    ),
  );
  if (hosts.length <= 1) {
    const only = hosts[0] ?? video.instance;
    return { text: only, title: only };
  }
  if (hosts.length === 2) {
    const text = `${hosts[0]} · ${hosts[1]}`;
    return { text, title: hosts.join(', ') };
  }
  return {
    text: `${hosts[0]} · +${hosts.length - 1}`,
    title: hosts.join(', '),
  };
}
