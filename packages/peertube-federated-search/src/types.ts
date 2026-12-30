/**
 * Sort orders supported across federated PeerTube search providers.
 */
export type SortOption = 'relevance' | 'trending' | 'newest' | 'oldest' | 'views' | 'likes';

/**
 * Duration bucket filter mapped to server-side `durationMin` / `durationMax`
 * (seconds) when supported by the active provider.
 */
export type DurationBucket = 'short' | 'medium' | 'long';

/**
 * Upload date recency filter mapped to server-side `startDate` when supported.
 */
export type DateWindow = 'today' | 'week' | 'month' | 'year';

/**
 * Source backend that produced a normalized video record.
 */
export type VideoSource = 'sepiasearch' | 'federation' | 'instance' | 'peerseek';

/**
 * Normalized, UI-agnostic video representation shared across all providers.
 */
export interface NormalizedVideo {
  /** PeerTube UUID (preferred) or shortUUID — safe for embeds and origin API calls. */
  id: string;
  /** Compact PeerTube shortUUID when available. */
  shortUUID?: string;
  title: string;
  description: string;
  /** True when the description came from a list endpoint that truncates text (e.g. 250 chars). */
  descriptionTruncated?: boolean;
  tags: string[];
  thumbnailUrl: string;
  previewUrl?: string;
  isLive: boolean;
  views: number;
  likes: number | null;
  dislikes?: number | null;
  comments: number | null;
  /** Primary origin PeerTube hostname (e.g. `tilvids.com`). */
  instance: string;
  /** All unique PeerTube hostnames observed for this video UUID (including mirrors/aliases). */
  instances?: string[];
  channel: string;
  channelHandle: string;
  account: string;
  accountHandle: string;
  category: string;
  categoryId?: number | null;
  language: string;
  licence?: string;
  captionLanguages?: string[];
  durationSeconds: number;
  publishedAt: string;
  originallyPublishedAt?: string | null;
  videoUrl: string;
  embedPath?: string;
  nsfw: boolean;
  source: VideoSource;
  /** Optional modern PeerTube metadata when exposed by the backend. */
  aspectRatio?: number | null;
  aiUsage?: boolean | string | null;
  commercialContent?: boolean | null;
  recommendationScope?: string | null;
  /** Marks whether this object has already been enriched from its origin instance. */
  enriched?: boolean;
  /** Optional 0–100 query relevance percentage populated on relevance-sorted searches. */
  relevanceScore?: number;
}

/**
 * Normalized search query passed to any `SearchProvider`.
 */
export interface SearchQuery {
  q?: string;
  sort?: SortOption;
  /** PeerTube category label (e.g. `"Science & Technology"`) or numeric ID string. */
  category?: string;
  /** ISO 639-1 language code (e.g. `"en"`). */
  language?: string;
  /** Subtitle/caption language code (client-side unless a provider indexes captions). */
  subtitleLanguage?: string;
  /** Restrict results to a single origin PeerTube hostname. */
  instance?: string;
  duration?: DurationBucket;
  date?: DateWindow;
  /** Defaults to `true` (include live streams). When `false`, live streams are excluded. */
  includeLive?: boolean;
  /** Defaults to `false` (hide NSFW). */
  includeNsfw?: boolean;
  page?: number;
  size?: number;
  signal?: AbortSignal;
}

/**
 * Paginated normalized response returned by every `SearchProvider`.
 */
export interface SearchPage {
  videos: NormalizedVideo[];
  total: number;
  page: number;
  size: number;
  hasMore: boolean;
  providerId: string;
  /** Present when a federated fan-out partially succeeded. */
  warnings?: string[];
}

/**
 * Declares what a provider supports natively on the server side so UIs can
 * promote/demote filters cleanly instead of guessing.
 */
export interface ProviderCapabilities {
  supportedSorts: SortOption[];
  supportsEmptyBrowse: boolean;
  supportsCategoryFilter: boolean;
  supportsLanguageFilter: boolean;
  supportsInstanceFilter: boolean;
  supportsDurationFilter: boolean;
  supportsDateFilter: boolean;
  supportsLiveFilter: boolean;
  supportsNsfwFilter: boolean;
  supportsCaptionsFilter: boolean;
  maxPageSize: number;
}

/**
 * Pluggable cache adapter interface so the library stays free of DOM/localStorage.
 */
export interface CacheAdapter<T = unknown> {
  get(key: string): T | null | undefined;
  set(key: string, value: T, ttlMs?: number): void;
  delete?(key: string): void;
}

/**
 * Dependency injection options accepted by providers and the unified client.
 */
export interface AdapterRuntimeOptions {
  fetch?: typeof globalThis.fetch;
  now?: () => number;
  timeoutMs?: number;
}

/**
 * Interface implemented by every search backend in `peertube-federated-search`.
 */
export interface SearchProvider {
  readonly id: string;
  readonly label: string;
  readonly isOpenSource: boolean;
  readonly capabilities: ProviderCapabilities;
  search(query: SearchQuery): Promise<SearchPage>;
}

/**
 * Raw PeerTube / Sepia Search video object shape (subset used during normalization).
 */
export interface RawPeerTubeVideo {
  id?: number | string;
  uuid?: string;
  shortUUID?: string;
  name?: string;
  description?: string | null;
  truncatedDescription?: string | null;
  tags?: string[];
  thumbnailPath?: string | null;
  thumbnailUrl?: string | null;
  thumbnails?: Array<{ path?: string; fileUrl?: string; url?: string; width?: number; height?: number; aspectRatio?: string }>;
  previewPath?: string | null;
  previewUrl?: string | null;
  embedPath?: string | null;
  embedUrl?: string | null;
  url?: string | null;
  host?: string | null;
  isLive?: boolean;
  views?: number;
  likes?: number;
  dislikes?: number;
  comments?: number;
  nsfw?: boolean;
  duration?: number;
  createdAt?: string;
  publishedAt?: string;
  originallyPublishedAt?: string | null;
  category?: { id?: number | null; label?: string | null } | number | null;
  language?: { id?: string | null; label?: string | null } | string | null;
  licence?: { id?: number | null; label?: string | null } | string | null;
  captionLanguages?: string[];
  aspectRatio?: number | null;
  aiUsage?: boolean | string | null;
  commercialContent?: boolean | null;
  recommendationScope?: string | null;
  account?: {
    name?: string;
    displayName?: string;
    host?: string;
  } | null;
  channel?: {
    name?: string;
    displayName?: string;
    host?: string;
  } | null;
}

export interface RawPeerTubeListResponse {
  total?: number;
  data?: RawPeerTubeVideo[];
}
