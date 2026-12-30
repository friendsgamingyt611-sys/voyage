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

const searchMemoryCache = new Map<string, { data: SearchPage; at: number }>();

const clientCacheAdapter = {
  get: (key: string) => searchMemoryCache.get(key) ?? null,
  set: (key: string, value: { data: SearchPage; at: number }) => {
    searchMemoryCache.set(key, value);
  },
  delete: (key: string) => {
    searchMemoryCache.delete(key);
  },
};

function settingsSignature(s: VoyageSettings): string {
  return JSON.stringify([
    s.backend,
    s.useDirectFederationBrowse,
    s.adapterSearchMode,
    s.customEndpointUrl.trim(),
    s.federationInstances,
  ]);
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
    const useCustom =
      settings.adapterSearchMode === 'custom' && settings.customEndpointUrl.trim().length > 0;
    const searchProvider = useCustom
      ? createPeerTubeInstanceProvider({
          baseUrl: settings.customEndpointUrl.trim(),
          id: `custom:${settings.customEndpointUrl.trim()}`,
          label: settings.customEndpointUrl.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, ''),
        })
      : createSepiaSearchProvider();

    const browseProvider = settings.useDirectFederationBrowse
      ? createDirectFederationProvider({
          instances: settings.federationInstances,
          localOnly: true,
        })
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
  return client.search(query, options);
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
