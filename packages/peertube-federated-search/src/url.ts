import { normalizeInstanceHost } from './defaults';
import { normalizePeerTubeVideo } from './normalize';
import type { AdapterRuntimeOptions, NormalizedVideo, RawPeerTubeVideo } from './types';

export interface ParsedPeerTubeVideoUrl {
  instance: string;
  id: string;
  startSeconds?: number;
  kind: 'short' | 'watch' | 'embed';
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHORT_UUID_RE = /^[1-9A-HJ-NP-Za-km-z]{16,28}$/;

const DOMAIN_LIKE_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)+\/\S+$/i;

function isValidVideoId(value: string): boolean {
  return UUID_RE.test(value) || SHORT_UUID_RE.test(value);
}

function parseStartSeconds(url: URL): number | undefined {
  const raw = url.searchParams.get('start') ?? url.searchParams.get('t');
  const fromHash = url.hash ? url.hash.replace(/^#t=/i, '') : '';
  const candidate = raw || (url.hash.toLowerCase().startsWith('#t=') ? fromHash : '');
  if (!candidate) return undefined;

  if (/^\d+$/.test(candidate)) {
    return Number(candidate);
  }
  const hms = candidate.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i);
  if (hms && (hms[1] || hms[2] || hms[3])) {
    return (Number(hms[1] ?? 0) * 3600) + (Number(hms[2] ?? 0) * 60) + Number(hms[3] ?? 0);
  }
  return undefined;
}

/**
 * Returns `true` when input looks like a URL (with or without `https://`),
 * even if it is not a recognized single PeerTube video URL (e.g. a playlist or typo).
 */
export function isLikelyUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  return /^https?:\/\//i.test(trimmed) || DOMAIN_LIKE_RE.test(trimmed);
}

/**
 * Parses common PeerTube single-video URLs into `{ instance, id, startSeconds, kind }`:
 * - `https://<instance>/w/<shortUUID>`
 * - `https://<instance>/videos/watch/<uuid-or-shortUUID>`
 * - `https://<instance>/videos/embed/<uuid-or-shortUUID>`
 * - Also accepts URLs pasted without protocol (e.g. `tilvids.com/w/<shortUUID>`).
 *
 * Playlist URLs (`/w/p/...` and `/videos/watch/playlist/...`) return `null`.
 */
export function parsePeerTubeVideoUrl(input: string): ParsedPeerTubeVideoUrl | null {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (!DOMAIN_LIKE_RE.test(candidate)) return null;
    candidate = `https://${candidate}`;
  }

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const instance = normalizeInstanceHost(url.hostname);
  if (!instance || !instance.includes('.')) return null;

  const segments = url.pathname.split('/').filter(Boolean);
  const startSeconds = parseStartSeconds(url);

  // /w/<shortUUID>  (exclude /w/p/<playlistId>)
  if (segments.length >= 2 && segments[0] === 'w') {
    if (segments[1] === 'p') return null;
    const id = segments[1];
    if (!isValidVideoId(id)) return null;
    return { instance, id, startSeconds, kind: 'short' };
  }

  // /videos/watch/<uuid-or-shortUUID>  (exclude /videos/watch/playlist/<id>)
  if (segments.length >= 3 && segments[0] === 'videos' && segments[1] === 'watch') {
    if (segments[2] === 'playlist') return null;
    const id = segments[2];
    if (!isValidVideoId(id)) return null;
    return { instance, id, startSeconds, kind: 'watch' };
  }

  // /videos/embed/<uuid-or-shortUUID>
  if (segments.length >= 3 && segments[0] === 'videos' && segments[1] === 'embed') {
    const id = segments[2];
    if (!isValidVideoId(id)) return null;
    return { instance, id, startSeconds, kind: 'embed' };
  }

  return null;
}

/**
 * Resolves a pasted PeerTube video URL directly against its origin instance's
 * `GET https://{instance}/api/v1/videos/{id}` endpoint without needing any search index.
 */
export async function resolvePeerTubeVideoByUrl(
  input: string,
  options: AdapterRuntimeOptions & { signal?: AbortSignal } = {},
): Promise<{ video: NormalizedVideo; parsed: ParsedPeerTubeVideoUrl } | null> {
  const parsed = parsePeerTubeVideoUrl(input);
  if (!parsed) return null;

  const fetchFn = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const timeoutMs = options.timeoutMs ?? 6_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const res = await fetchFn(
      `https://${parsed.instance}/api/v1/videos/${encodeURIComponent(parsed.id)}`,
      { signal: controller.signal },
    );
    if (!res.ok) return null;
    const raw = (await res.json()) as RawPeerTubeVideo;
    const video = normalizePeerTubeVideo(raw, 'instance', parsed.instance);
    if (!video.id) return null;
    return { video: { ...video, enriched: true }, parsed };
  } catch (err) {
    if (options.signal?.aborted) throw err;
    return null;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}
