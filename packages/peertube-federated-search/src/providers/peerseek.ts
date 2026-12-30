import type {
  AdapterRuntimeOptions,
  NormalizedVideo,
  ProviderCapabilities,
  SearchPage,
  SearchProvider,
  SearchQuery,
} from '../types';

export interface PeerSeekProviderOptions extends AdapterRuntimeOptions {
  baseUrl?: string;
}

interface RawPeerSeekVideo {
  id: string;
  title: string;
  description: string;
  tags: string[];
  thumbnailUrl: string;
  isLive: boolean;
  views: number;
  likes: number;
  comments: number;
  instance: string;
  channel: string;
  channelHandle: string;
  account: string;
  accountHandle: string;
  category: string;
  language: string;
  captionLanguages?: string[];
  durationSeconds: number;
  publishedAt: string;
  videoUrl: string;
  nsfw: boolean;
}

interface RawPeerSeekResponse {
  videos?: RawPeerSeekVideo[];
  total?: number;
  page?: number;
  size?: number;
  hasMore?: boolean;
}

export const PEERSEEK_CAPABILITIES: ProviderCapabilities = {
  supportedSorts: ['relevance', 'trending', 'newest', 'views', 'likes'],
  supportsEmptyBrowse: true,
  supportsCategoryFilter: true,
  supportsLanguageFilter: true,
  supportsInstanceFilter: true,
  supportsDurationFilter: false,
  supportsDateFilter: false,
  supportsLiveFilter: true,
  supportsNsfwFilter: true,
  supportsCaptionsFilter: false,
  maxPageSize: 100,
};

/**
 * Optional, opt-in provider for the proprietary PeerSeek API (`peerseek.video`).
 *
 * Intentionally exported under the isolated subpath `peertube-federated-search/peerseek`
 * so consumers using only the open-source core never import or bundle it.
 */
export function createPeerSeekProvider(
  options: PeerSeekProviderOptions = {},
): SearchProvider {
  const baseUrl = (options.baseUrl ?? 'https://peerseek.video/v1').replace(/\/+$/, '');
  const fetchFn = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  return {
    id: 'peerseek',
    label: 'PeerSeek (Legacy)',
    isOpenSource: false,
    capabilities: PEERSEEK_CAPABILITIES,

    async search(query: SearchQuery): Promise<SearchPage> {
      const page = Math.max(1, query.page ?? 1);
      const size = Math.max(1, Math.min(PEERSEEK_CAPABILITIES.maxPageSize, query.size ?? 24));
      const searchText = query.q?.trim() ?? '';

      const url = new URL(`${baseUrl}/search`);
      if (searchText) url.searchParams.set('q', searchText);
      url.searchParams.set('sort', query.sort ?? (searchText ? 'relevance' : 'trending'));
      if (query.category) url.searchParams.set('category', query.category);
      if (query.language) url.searchParams.set('language', query.language);
      if (query.instance) url.searchParams.set('instance', query.instance);
      if (query.includeLive === false) url.searchParams.set('live', 'false');
      if (query.includeNsfw) url.searchParams.set('nsfw', 'true');
      url.searchParams.set('page', String(page));
      url.searchParams.set('size', String(size));

      const res = await fetchFn(url.toString(), { signal: query.signal });
      if (!res.ok) {
        throw new Error(`PeerSeek API error: ${res.status} ${res.statusText}`);
      }
      const data = (await res.json()) as RawPeerSeekResponse;
      const videos: NormalizedVideo[] = (data.videos ?? []).map((v) => ({
        id: v.id,
        title: v.title,
        description: v.description,
        tags: v.tags ?? [],
        thumbnailUrl: v.thumbnailUrl,
        isLive: Boolean(v.isLive),
        views: v.views ?? 0,
        likes: typeof v.likes === 'number' ? v.likes : null,
        comments: typeof v.comments === 'number' ? v.comments : null,
        instance: v.instance,
        channel: v.channel,
        channelHandle: v.channelHandle,
        account: v.account,
        accountHandle: v.accountHandle,
        category: v.category,
        language: v.language,
        captionLanguages: v.captionLanguages,
        durationSeconds: v.durationSeconds ?? 0,
        publishedAt: v.publishedAt,
        videoUrl: v.videoUrl,
        nsfw: Boolean(v.nsfw),
        source: 'peerseek',
        enriched: true,
      }));

      const total = typeof data.total === 'number' ? data.total : videos.length;
      return {
        videos,
        total,
        page,
        size,
        hasMore: Boolean(data.hasMore),
        providerId: 'peerseek',
      };
    },
  };
}
