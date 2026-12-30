import type { AdapterRuntimeOptions } from './types';

export interface VideoStreamOption {
  resolution: number;
  label: string;
  url: string;
  mimeType: string;
  size?: number;
}

export interface VideoCaptionTrack {
  language: string;
  label: string;
  url: string;
}

export interface VideoChapter {
  timecode: number;
  title: string;
}

export interface VideoStoryboard {
  url: string;
  totalWidth: number;
  totalHeight: number;
  spriteWidth: number;
  spriteHeight: number;
  spriteDuration: number;
}

export interface ResolvedVideoStreams {
  instance: string;
  videoId: string;
  isLive: boolean;
  hlsUrl: string | null;
  progressiveFiles: VideoStreamOption[];
  captions: VideoCaptionTrack[];
  chapters: VideoChapter[];
  storyboard: VideoStoryboard | null;
  durationSeconds?: number;
}

interface RawVideoFile {
  resolution?: { id?: number; label?: string };
  size?: number;
  fileUrl?: string;
  fileDownloadUrl?: string;
  magnetUri?: string;
}

interface RawStreamingPlaylist {
  type?: number;
  playlistUrl?: string;
  files?: RawVideoFile[];
}

interface RawStreamVideoResponse {
  isLive?: boolean;
  duration?: number;
  files?: RawVideoFile[];
  streamingPlaylists?: RawStreamingPlaylist[];
}

interface RawCaptionResponse {
  data?: Array<{
    language?: { id?: string; label?: string };
    captionPath?: string;
    fileUrl?: string;
  }>;
}

interface RawChaptersResponse {
  chapters?: Array<{
    timecode?: number;
    title?: string;
  }>;
}

interface RawStoryboardsResponse {
  storyboards?: Array<{
    fileUrl?: string;
    storyboardPath?: string;
    totalWidth?: number;
    totalHeight?: number;
    spriteWidth?: number;
    spriteHeight?: number;
    spriteDuration?: number;
  }>;
}

function guessMimeType(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes('.webm')) return 'video/webm';
  if (lower.includes('.m3u8')) return 'application/x-mpegURL';
  return 'video/mp4';
}

function normalizeFile(raw: RawVideoFile): VideoStreamOption | null {
  const resId = typeof raw.resolution?.id === 'number' ? raw.resolution.id : -1;
  // Exclude PeerTube's "Audio only" file (resolution id 0) from video quality choices.
  if (resId === 0) return null;

  const url = raw.fileUrl || raw.fileDownloadUrl || '';
  if (!url || !/^https?:\/\//i.test(url)) return null;

  const label = raw.resolution?.label || (resId > 0 ? `${resId}p` : 'Video');
  return {
    resolution: resId > 0 ? resId : 0,
    label,
    url,
    mimeType: guessMimeType(url),
    size: typeof raw.size === 'number' ? raw.size : undefined,
  };
}

function toAbsolute(pathOrUrl: string, host: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const p = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `https://${host}${p}`;
}

/**
 * Resolves playable stream URLs (HLS master playlist + direct per-resolution MP4/WebM
 * files excluding audio-only) and optional caption tracks from a PeerTube instance.
 */
export async function resolveVideoStreams(
  instance: string,
  videoId: string,
  options: AdapterRuntimeOptions & { signal?: AbortSignal; includeCaptions?: boolean } = {},
): Promise<ResolvedVideoStreams | null> {
  if (!instance || !videoId) return null;

  const fetchFn = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const timeoutMs = options.timeoutMs ?? 6_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onExternalAbort, { once: true });

  const encodedId = encodeURIComponent(videoId);

  try {
    const videoReq = fetchFn(`https://${instance}/api/v1/videos/${encodedId}`, {
      signal: controller.signal,
    }).then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as RawStreamVideoResponse;
    });

    const captionsReq =
      options.includeCaptions === false
        ? Promise.resolve<RawCaptionResponse>({ data: [] })
        : fetchFn(`https://${instance}/api/v1/videos/${encodedId}/captions`, {
            signal: controller.signal,
          })
            .then(async (res) => (res.ok ? ((await res.json()) as RawCaptionResponse) : { data: [] }))
            .catch(() => ({ data: [] }));

    const chaptersReq = fetchFn(`https://${instance}/api/v1/videos/${encodedId}/chapters`, {
      signal: controller.signal,
    })
      .then(async (res) => (res.ok ? ((await res.json()) as RawChaptersResponse) : { chapters: [] }))
      .catch(() => ({ chapters: [] }));

    const storyboardsReq = fetchFn(`https://${instance}/api/v1/videos/${encodedId}/storyboards`, {
      signal: controller.signal,
    })
      .then(async (res) =>
        res.ok ? ((await res.json()) as RawStoryboardsResponse) : { storyboards: [] },
      )
      .catch(() => ({ storyboards: [] }));

    const [videoData, captionData, chapterData, storyboardData] = await Promise.all([
      videoReq,
      captionsReq,
      chaptersReq,
      storyboardsReq,
    ]);

    const hlsPlaylist = (videoData.streamingPlaylists ?? []).find(
      (p) => p.type === 1 && typeof p.playlistUrl === 'string' && p.playlistUrl.length > 0,
    );
    const hlsUrl = hlsPlaylist?.playlistUrl ?? null;

    const byResolution = new Map<number, VideoStreamOption>();
    const allRawFiles = [
      ...(videoData.files ?? []),
      ...(hlsPlaylist?.files ?? []),
    ];

    for (const raw of allRawFiles) {
      const norm = normalizeFile(raw);
      if (!norm) continue;
      // Prefer progressive web-videos over fragmented HLS MP4s when both exist for same resolution.
      const existing = byResolution.get(norm.resolution);
      const isFragmented = norm.url.includes('-fragmented.');
      if (!existing || (existing.url.includes('-fragmented.') && !isFragmented)) {
        byResolution.set(norm.resolution, norm);
      }
    }

    const progressiveFiles = Array.from(byResolution.values()).sort(
      (a, b) => b.resolution - a.resolution,
    );

    const captions: VideoCaptionTrack[] = (captionData.data ?? [])
      .map((c) => {
        const ref = c.fileUrl || c.captionPath;
        const lang = c.language?.id?.toLowerCase();
        if (!ref || !lang) return null;
        return {
          language: lang,
          label: c.language?.label || lang.toUpperCase(),
          url: toAbsolute(ref, instance),
        };
      })
      .filter((c): c is VideoCaptionTrack => c !== null);

    const chapters: VideoChapter[] = (chapterData.chapters ?? [])
      .filter(
        (c): c is { timecode: number; title: string } =>
          typeof c.timecode === 'number' && typeof c.title === 'string' && c.title.trim().length > 0,
      )
      .map((c) => ({ timecode: c.timecode, title: c.title.trim() }))
      .sort((a, b) => a.timecode - b.timecode);

    const rawBoard = (storyboardData.storyboards ?? []).find(
      (s) =>
        Boolean(s.fileUrl || s.storyboardPath) &&
        typeof s.totalWidth === 'number' &&
        typeof s.totalHeight === 'number' &&
        typeof s.spriteWidth === 'number' &&
        typeof s.spriteHeight === 'number' &&
        typeof s.spriteDuration === 'number' &&
        s.spriteWidth > 0 &&
        s.spriteHeight > 0 &&
        s.spriteDuration > 0,
    );
    const storyboard: VideoStoryboard | null = rawBoard
      ? {
          url: toAbsolute((rawBoard.fileUrl || rawBoard.storyboardPath)!, instance),
          totalWidth: rawBoard.totalWidth!,
          totalHeight: rawBoard.totalHeight!,
          spriteWidth: rawBoard.spriteWidth!,
          spriteHeight: rawBoard.spriteHeight!,
          spriteDuration: rawBoard.spriteDuration!,
        }
      : null;

    return {
      instance,
      videoId,
      isLive: Boolean(videoData.isLive),
      hlsUrl,
      progressiveFiles,
      captions,
      chapters,
      storyboard,
      durationSeconds: typeof videoData.duration === 'number' ? videoData.duration : undefined,
    };
  } catch (err) {
    if (options.signal?.aborted) throw err;
    return null;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Picks the best initial direct video file (prefers up to 1080p, closest to 720p first).
 */
export function pickDefaultProgressiveFile(
  files: VideoStreamOption[],
): VideoStreamOption | null {
  if (files.length === 0) return null;
  const preferred =
    files.find((f) => f.resolution === 720) ??
    files.find((f) => f.resolution === 1080) ??
    files.find((f) => f.resolution <= 1080 && f.resolution >= 480) ??
    files[0];
  return preferred ?? null;
}

/**
 * Lightweight CORS check for an HLS master playlist URL so players can fall back
 * cleanly to direct MP4 files when an instance omits `Access-Control-Allow-Origin`.
 */
export async function canFetchHlsWithCors(
  hlsUrl: string,
  options: AdapterRuntimeOptions & { signal?: AbortSignal } = {},
): Promise<boolean> {
  const fetchFn = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const timeoutMs = options.timeoutMs ?? 2_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    // Use GET instead of HEAD because some PeerTube servers (e.g. tilvids.com)
    // omit `Access-Control-Allow-Origin` on HEAD responses while allowing GET.
    const res = await fetchFn(hlsUrl, {
      method: 'GET',
      mode: 'cors',
      signal: controller.signal,
    });
    const ok = res.ok;
    void res.body?.cancel().catch(() => {
      // Ignore cancel errors
    });
    return ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}
