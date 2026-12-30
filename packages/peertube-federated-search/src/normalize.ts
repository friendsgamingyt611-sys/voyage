import { resolveCategoryLabel } from './categories';
import type {
  DateWindow,
  DurationBucket,
  NormalizedVideo,
  RawPeerTubeVideo,
  SortOption,
  VideoSource,
} from './types.ts';

const HASHTAG_RE = /(?:^|\s)#([\p{L}\d_]+)/gu;
const DAY_MS = 86_400_000;

const DATE_WINDOWS_DAYS: Record<DateWindow, number> = {
  today: 1,
  week: 7,
  month: 30,
  year: 365,
};

export function extractHashtags(text: string): string[] {
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(HASHTAG_RE)) {
    const tag = match[1];
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      tags.push(tag);
    }
  }
  return tags;
}

export function resolveInstanceHost(
  raw: RawPeerTubeVideo,
  fallbackHost?: string,
): string {
  if (raw.host) return raw.host.toLowerCase();
  if (raw.channel?.host) return raw.channel.host.toLowerCase();
  if (raw.account?.host) return raw.account.host.toLowerCase();
  if (raw.url) {
    try {
      return new URL(raw.url).hostname.toLowerCase();
    } catch {
      // Ignore invalid URL
    }
  }
  return (fallbackHost ?? '').toLowerCase();
}

function toAbsoluteUrl(pathOrUrl: string | null | undefined, host: string): string {
  if (!pathOrUrl) return '';
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  if (!host) return '';
  const path = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `https://${host}${path}`;
}

function resolveThumbnailUrl(raw: RawPeerTubeVideo, instance: string): string {
  if (raw.thumbnailUrl && /^https?:\/\//i.test(raw.thumbnailUrl)) {
    return raw.thumbnailUrl;
  }
  if (raw.thumbnailPath) {
    return toAbsoluteUrl(raw.thumbnailPath, instance);
  }
  if (raw.thumbnails?.length) {
    // Prefer 16:9 thumbnails around 480–1280px wide (supports PeerTube v7+ `fileUrl` objects).
    const candidates = raw.thumbnails.filter((t) => Boolean(t.fileUrl || t.url || t.path));
    const wide = candidates.filter((t) => !t.aspectRatio || t.aspectRatio === '16:9');
    const pool = wide.length > 0 ? wide : candidates;
    const scored = [...pool].sort((a, b) => {
      const aw = a.width ?? 0;
      const bw = b.width ?? 0;
      const aIdeal = aw >= 480 && aw <= 1280 ? 1 : 0;
      const bIdeal = bw >= 480 && bw <= 1280 ? 1 : 0;
      if (aIdeal !== bIdeal) return bIdeal - aIdeal;
      return bw - aw;
    });
    const best = scored[0];
    const ref = best?.fileUrl || best?.url || best?.path;
    if (ref) {
      return toAbsoluteUrl(ref, instance);
    }
  }
  return '';
}

function resolveLanguageCode(
  raw: { id?: string | null; label?: string | null } | string | null | undefined,
): string {
  if (!raw) return '';
  if (typeof raw === 'string') return raw.toLowerCase();
  return raw.id ? raw.id.toLowerCase() : '';
}

/**
 * Normalizes a raw PeerTube or Sepia Search video JSON object into a `NormalizedVideo`.
 *
 * Importantly, `id` always prefers `uuid` (then `shortUUID`) over PeerTube's numeric
 * instance-local `id` so embeds, comments, and cross-instance deduplication work cleanly.
 */
export function normalizePeerTubeVideo(
  raw: RawPeerTubeVideo,
  source: VideoSource,
  fallbackHost?: string,
  options?: { listTruncated?: boolean },
): NormalizedVideo {
  const instance = resolveInstanceHost(raw, fallbackHost);
  const id = raw.uuid || raw.shortUUID || String(raw.id ?? '');
  const description = typeof raw.description === 'string'
    ? raw.description
    : typeof raw.truncatedDescription === 'string'
      ? raw.truncatedDescription
      : '';

  const rawTags = Array.isArray(raw.tags)
    ? raw.tags.map((t) => t.replace(/^#/, '').trim()).filter(Boolean)
    : [];
  const tags = rawTags.length > 0 ? rawTags : extractHashtags(description);

  const { id: categoryId, label: category } = resolveCategoryLabel(raw.category);
  const publishedAt =
    raw.publishedAt || raw.originallyPublishedAt || raw.createdAt || new Date(0).toISOString();

  const videoUrl =
    raw.url ||
    (instance && (raw.shortUUID || raw.uuid)
      ? `https://${instance}/w/${raw.shortUUID || raw.uuid}`
      : '');

  const licence =
    typeof raw.licence === 'string' ? raw.licence : raw.licence?.label ?? undefined;

  const listTruncated =
    Boolean(options?.listTruncated) &&
    typeof raw.truncatedDescription === 'string' &&
    description.length > 0 &&
    description.length <= 255;

  return {
    id,
    shortUUID: raw.shortUUID,
    title: raw.name ?? '',
    description,
    descriptionTruncated: listTruncated,
    tags,
    thumbnailUrl: resolveThumbnailUrl(raw, instance),
    previewUrl: raw.previewUrl
      ? toAbsoluteUrl(raw.previewUrl, instance)
      : raw.previewPath
        ? toAbsoluteUrl(raw.previewPath, instance)
        : undefined,
    isLive: Boolean(raw.isLive),
    views: typeof raw.views === 'number' ? raw.views : 0,
    likes: typeof raw.likes === 'number' ? raw.likes : null,
    dislikes: typeof raw.dislikes === 'number' ? raw.dislikes : null,
    comments: typeof raw.comments === 'number' ? raw.comments : null,
    instance,
    instances: instance ? [instance] : [],
    channel: raw.channel?.displayName || raw.channel?.name || '',
    channelHandle: raw.channel?.name || '',
    account: raw.account?.displayName || raw.account?.name || '',
    accountHandle: raw.account?.name || '',
    category,
    categoryId,
    language: resolveLanguageCode(raw.language),
    licence,
    captionLanguages: Array.isArray(raw.captionLanguages)
      ? raw.captionLanguages.map((c) => c.toLowerCase())
      : undefined,
    durationSeconds: typeof raw.duration === 'number' ? raw.duration : 0,
    publishedAt,
    originallyPublishedAt: raw.originallyPublishedAt ?? null,
    videoUrl,
    embedPath: raw.embedPath ?? undefined,
    nsfw: Boolean(raw.nsfw),
    source,
    aspectRatio: typeof raw.aspectRatio === 'number' ? raw.aspectRatio : null,
    aiUsage: raw.aiUsage ?? null,
    commercialContent:
      typeof raw.commercialContent === 'boolean' ? raw.commercialContent : null,
    recommendationScope: raw.recommendationScope ?? null,
    enriched: source !== 'federation' && !listTruncated && Array.isArray(raw.tags),
  };
}

export function mapSortToPeerTube(sort: SortOption | undefined, hasQuery: boolean): string {
  const effective = sort ?? (hasQuery ? 'relevance' : 'trending');
  switch (effective) {
    case 'relevance':
      return hasQuery ? '-match' : '-trending';
    case 'newest':
      return '-publishedAt';
    case 'oldest':
      return 'publishedAt';
    case 'views':
      return '-views';
    case 'likes':
      return '-likes';
    case 'trending':
    default:
      return '-trending';
  }
}

export function durationBucketToRange(
  bucket?: DurationBucket,
): { durationMin?: number; durationMax?: number } {
  if (bucket === 'short') return { durationMax: 239 };
  if (bucket === 'medium') return { durationMin: 240, durationMax: 1200 };
  if (bucket === 'long') return { durationMin: 1201 };
  return {};
}

export function dateWindowToStartIso(
  window?: DateWindow,
  nowMs: number = Date.now(),
): string | undefined {
  if (!window) return undefined;
  const days = DATE_WINDOWS_DAYS[window];
  if (!days) return undefined;
  return new Date(nowMs - days * DAY_MS).toISOString();
}

/**
 * Balanced recency + engagement score shared by Sepia Search trending merging
 * and Direct Federation browsing. Ensures high-view/high-like recent videos
 * are not hidden when an upstream `hotScore` is missing (`null`).
 */
export function computeTrendingScore(
  video: Pick<NormalizedVideo, 'views' | 'likes' | 'comments' | 'publishedAt'>,
  nowMs: number = Date.now(),
): number {
  const publishedMs = Date.parse(video.publishedAt);
  const ageDays = Number.isFinite(publishedMs)
    ? Math.max(0, (nowMs - publishedMs) / DAY_MS)
    : 3650;
  const engagement = Math.log1p(
    Math.max(0, video.views) +
      Math.max(0, video.likes ?? 0) * 12 +
      Math.max(0, video.comments ?? 0) * 8,
  );
  const recency = 1 / Math.pow(1 + ageDays / 30, 0.65);
  return engagement * (0.2 + 0.8 * recency);
}

/**
 * Collapses duplicate records sharing the same PeerTube UUID into one item while
 * preserving every unique hostname observed for that video inside `instances[]`.
 * Also keeps the highest engagement counters and fullest description seen.
 */
export function dedupeVideosByUuid(videos: NormalizedVideo[]): NormalizedVideo[] {
  const byKey = new Map<string, NormalizedVideo>();
  const out: NormalizedVideo[] = [];

  for (const video of videos) {
    const key = video.id || `${video.instance}:${video.title}`;
    const existing = byKey.get(key);

    if (!existing) {
      const normalizedInstances = Array.from(
        new Set([...(video.instances ?? []), ...(video.instance ? [video.instance] : [])]),
      );
      const copy: NormalizedVideo = { ...video, instances: normalizedInstances };
      byKey.set(key, copy);
      out.push(copy);
      continue;
    }

    const mergedInstances = new Set(existing.instances ?? []);
    if (existing.instance) mergedInstances.add(existing.instance);
    if (video.instance) mergedInstances.add(video.instance);
    for (const host of video.instances ?? []) {
      if (host) mergedInstances.add(host);
    }
    existing.instances = Array.from(mergedInstances);

    if (video.views > existing.views) existing.views = video.views;
    if (video.likes !== null && (existing.likes === null || video.likes > existing.likes)) {
      existing.likes = video.likes;
    }
    if (
      video.comments !== null &&
      (existing.comments === null || video.comments > existing.comments)
    ) {
      existing.comments = video.comments;
    }
    if (video.description.length > existing.description.length) {
      existing.description = video.description;
      existing.descriptionTruncated = video.descriptionTruncated;
    }
    if (!existing.thumbnailUrl && video.thumbnailUrl) {
      existing.thumbnailUrl = video.thumbnailUrl;
    }
  }

  return out;
}

/**
 * Spreads burst-uploading channels on Trending browse without removing any video:
 * keeps up to `maxPerChannel` items per channel in the primary pass and appends
 * remaining items afterward in their original score order.
 */
export function diversifyByChannel(
  videos: NormalizedVideo[],
  maxPerChannel = 2,
): NormalizedVideo[] {
  const counts = new Map<string, number>();
  const primary: NormalizedVideo[] = [];
  const overflow: NormalizedVideo[] = [];

  for (const video of videos) {
    const key = `${video.instance}:${(video.channelHandle || video.channel).toLowerCase()}`;
    const seen = counts.get(key) ?? 0;
    if (seen < maxPerChannel) {
      counts.set(key, seen + 1);
      primary.push(video);
    } else {
      overflow.push(video);
    }
  }

  return [...primary, ...overflow];
}

/**
 * Computes a transparent 0–100 relevance match percentage comparing a video's
 * title, tags, channel, and description against a search query.
 *
 * - Exact phrase in title: 95–100
 * - All query words in title: up to 94
 * - Partial matches across title, tags/channel, and description: scaled 0–89
 */
export function computeRelevanceScore(
  video: Pick<NormalizedVideo, 'title' | 'tags' | 'channel' | 'channelHandle' | 'description'>,
  query: string,
): number {
  const cleanQuery = query.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!cleanQuery) return 0;

  const title = (video.title ?? '').toLowerCase();
  const tagsAndChannel = [
    ...(video.tags ?? []),
    video.channel ?? '',
    video.channelHandle ?? '',
  ]
    .join(' ')
    .toLowerCase();
  const description = (video.description ?? '').toLowerCase();

  // Exact full-title match or exact phrase inside title ranks highest.
  if (title.trim() === cleanQuery) {
    return 100;
  }
  if (title.includes(cleanQuery)) {
    const ratio = cleanQuery.length / Math.max(cleanQuery.length, title.length);
    return Math.min(99, Math.round(95 + ratio * 4));
  }

  const tokens = Array.from(
    new Set(cleanQuery.split(/[^\p{L}\p{N}]+/u).filter((t) => t.length > 0)),
  );
  if (tokens.length === 0) return 0;

  let titleHits = 0;
  let metaHits = 0;
  let descHits = 0;

  for (const token of tokens) {
    if (title.includes(token)) {
      titleHits += 1;
    } else if (tagsAndChannel.includes(token)) {
      metaHits += 1;
    } else if (description.includes(token)) {
      descHits += 1;
    }
  }

  const total = tokens.length;
  let score =
    (titleHits / total) * 72 +
    (metaHits / total) * 42 +
    (descHits / total) * 22;

  if (titleHits === total) {
    score = Math.max(score, 85) + 9;
  }

  return Math.max(0, Math.min(94, Math.round(score)));
}

/**
 * Attaches `relevanceScore` (0–100) to every video and sorts descending by
 * match quality, preserving upstream order as the tie-breaker.
 */
export function rankByRelevance(
  videos: NormalizedVideo[],
  query: string,
): NormalizedVideo[] {
  const scored = videos.map((video, index) => ({
    video: { ...video, relevanceScore: computeRelevanceScore(video, query) },
    index,
  }));
  scored.sort((a, b) => {
    const diff = (b.video.relevanceScore ?? 0) - (a.video.relevanceScore ?? 0);
    return diff !== 0 ? diff : a.index - b.index;
  });
  return scored.map((entry) => entry.video);
}

export function buildPeerTubeEmbedUrl(
  video: Pick<NormalizedVideo, 'instance' | 'id' | 'shortUUID' | 'embedPath'>,
): string {
  if (video.embedPath) {
    return toAbsoluteUrl(video.embedPath, video.instance);
  }
  return `https://${video.instance}/videos/embed/${video.shortUUID || video.id}`;
}
