import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MediaPlayer,
  MediaProvider,
  Menu,
  Poster,
  Track,
  type MediaPlayerInstance,
} from '@vidstack/react';
import {
  DefaultMenuButton,
  DefaultMenuRadioGroup,
  DefaultVideoLayout,
  defaultLayoutIcons,
  type DefaultLayoutIconProps,
} from '@vidstack/react/player/layouts/default';
import '@vidstack/react/player/styles/default/theme.css';
import '@vidstack/react/player/styles/default/layouts/video.css';
import {
  canFetchHlsWithCors,
  pickDefaultProgressiveFile,
  resolveVideoStreams,
  type ResolvedVideoStreams,
  type VideoStreamOption,
} from 'peertube-federated-search';
import { getEmbedUrl, type VideoItem } from '../../api/voyageClient';

export interface SeekRequest {
  seconds: number;
  nonce: number;
}

interface VoyagePlayerProps {
  video: VideoItem;
  instances: string[];
  activeInstance: string;
  onSelectInstance?: (host: string) => void;
  seekRequest?: SeekRequest | null;
  onTimeUpdate?: (seconds: number) => void;
}

const BUFFER_FALLBACK_TIMEOUT_MS = 3_500;

type PlayerMode = 'loading' | 'hls' | 'progressive' | 'iframe';

function GlobeMenuIcon({ className }: DefaultLayoutIconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </svg>
  );
}

/**
 * Vidstack-powered video player with native PeerTube Instance & Quality submenus
 * inside the player Settings gear menu, timestamp-preserving mirror/quality switching,
 * and automatic fallback to PeerTube's embedded iframe when direct streams fail or
 * lack CORS headers.
 */
export function VoyagePlayer({
  video,
  instances,
  activeInstance,
  onSelectInstance,
  seekRequest,
  onTimeUpdate,
}: VoyagePlayerProps) {
  const playerRef = useRef<MediaPlayerInstance | null>(null);
  const resumeTimeRef = useRef<number | null>(null);
  const resumePlayingRef = useRef<boolean>(false);
  const lastReportedTimeRef = useRef<number>(-1);
  const lastSeekNonceRef = useRef<number>(-1);
  const stallTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasPlayedRef = useRef<boolean>(false);

  const [mode, setMode] = useState<PlayerMode>('loading');
  const [streams, setStreams] = useState<ResolvedVideoStreams | null>(null);
  const [selectedFileUrl, setSelectedFileUrl] = useState<string>('');
  const [manualIframe, setManualIframe] = useState(false);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const clearStallTimer = useCallback(() => {
    if (stallTimerRef.current !== null) {
      clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
  }, []);

  // Reset manual iframe override when picking a different video.
  useEffect(() => {
    clearStallTimer();
    hasPlayedRef.current = false;
    setManualIframe(false);
    setFallbackReason(null);
    resumeTimeRef.current = null;
    resumePlayingRef.current = false;
  }, [video.id, clearStallTimer]);

  // Clear stall watchdog on unmount.
  useEffect(() => () => clearStallTimer(), [clearStallTimer]);

  // Resolve direct HLS / progressive MP4 streams for the active instance.
  useEffect(() => {
    if (manualIframe) {
      setMode('iframe');
      return;
    }

    const controller = new AbortController();
    setMode('loading');
    setStreams(null);
    setSelectedFileUrl('');

    (async () => {
      const resolved = await resolveVideoStreams(activeInstance, video.id, {
        signal: controller.signal,
        includeCaptions: true,
      });

      if (controller.signal.aborted) return;

      if (!resolved) {
        setMode('iframe');
        return;
      }

      setStreams(resolved);

      // Try HLS first only when the origin allows CORS (avoids broken hls.js requests
      // on instances like tilvids.com that omit Access-Control-Allow-Origin on .m3u8).
      if (resolved.hlsUrl) {
        const hlsCorsOk = await canFetchHlsWithCors(resolved.hlsUrl, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (hlsCorsOk) {
          setMode('hls');
          return;
        }
      }

      const bestFile = pickDefaultProgressiveFile(resolved.progressiveFiles);
      if (bestFile) {
        setSelectedFileUrl(bestFile.url);
        setMode('progressive');
        return;
      }

      setFallbackReason('Direct stream unavailable');
      setMode('iframe');
    })().catch(() => {
      if (!controller.signal.aborted) {
        setFallbackReason('Direct stream unavailable');
        setMode('iframe');
      }
    });

    return () => controller.abort();
  }, [activeInstance, video.id, manualIframe, retryNonce]);

  // Handle chapter seeks cleanly without reloading the player.
  useEffect(() => {
    if (!seekRequest || seekRequest.nonce === lastSeekNonceRef.current) return;
    lastSeekNonceRef.current = seekRequest.nonce;

    if (mode === 'iframe') {
      return;
    }
    const player = playerRef.current;
    if (player) {
      player.currentTime = seekRequest.seconds;
      void player.play().catch(() => {
        // Autoplay may be blocked by browser policy
      });
    }
  }, [seekRequest, mode]);

  const capturePlaybackState = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    if (player.currentTime > 0) {
      resumeTimeRef.current = player.currentTime;
    }
    resumePlayingRef.current = !player.paused;
  }, []);

  const handleInstanceSwitch = useCallback(
    (nextHost: string) => {
      if (!onSelectInstance || nextHost === activeInstance) return;
      capturePlaybackState();
      onSelectInstance(nextHost);
    },
    [onSelectInstance, activeInstance, capturePlaybackState],
  );

  const handleProgressiveQualityChange = useCallback(
    (nextUrl: string) => {
      if (!nextUrl || nextUrl === selectedFileUrl) return;
      capturePlaybackState();
      setSelectedFileUrl(nextUrl);
    },
    [selectedFileUrl, capturePlaybackState],
  );

  const triggerFallback = useCallback(
    (reason: string) => {
      clearStallTimer();
      capturePlaybackState();
      // Only step from HLS -> progressive MP4 if a non-fragmented web video exists;
      // otherwise jump directly to the embedded iframe to avoid stalling on large fragmented MP4s.
      if (mode === 'hls' && streams) {
        const directWebFiles = streams.progressiveFiles.filter(
          (f) => !f.url.includes('-fragmented.'),
        );
        const best = pickDefaultProgressiveFile(directWebFiles);
        if (best) {
          setSelectedFileUrl(best.url);
          setMode('progressive');
          return;
        }
      }
      setFallbackReason(reason);
      setMode('iframe');
    },
    [mode, streams, capturePlaybackState, clearStallTimer],
  );

  const armStallWatchdog = useCallback(
    (reason: string) => {
      if (mode !== 'hls' && mode !== 'progressive') return;
      if (stallTimerRef.current !== null) return;
      stallTimerRef.current = setTimeout(() => {
        stallTimerRef.current = null;
        triggerFallback(reason);
      }, BUFFER_FALLBACK_TIMEOUT_MS);
    },
    [mode, triggerFallback],
  );

  const handleCanPlay = useCallback(() => {
    clearStallTimer();
    const player = playerRef.current;
    if (!player) return;
    if (resumeTimeRef.current !== null) {
      const target = resumeTimeRef.current;
      resumeTimeRef.current = null;
      player.currentTime = target;
      if (resumePlayingRef.current) {
        resumePlayingRef.current = false;
        void player.play().catch(() => {
          // Ignore autoplay restriction
        });
      }
    }
  }, [clearStallTimer]);

  const handleError = useCallback(() => {
    triggerFallback('Direct playback failed');
  }, [triggerFallback]);

  // Arm initial load watchdog whenever entering HLS or progressive playback.
  useEffect(() => {
    if (mode !== 'hls' && mode !== 'progressive') {
      clearStallTimer();
      return;
    }
    hasPlayedRef.current = false;
    armStallWatchdog('Slow loading (>3.5s)');
    return () => clearStallTimer();
  }, [mode, selectedFileUrl, activeInstance, armStallWatchdog, clearStallTimer]);

  const activeFile: VideoStreamOption | null = useMemo(() => {
    if (!streams) return null;
    return (
      streams.progressiveFiles.find((f) => f.url === selectedFileUrl) ??
      pickDefaultProgressiveFile(streams.progressiveFiles)
    );
  }, [streams, selectedFileUrl]);

  const currentSrc = useMemo(() => {
    if (mode === 'hls' && streams?.hlsUrl) {
      return { src: streams.hlsUrl, type: 'application/x-mpegurl' as const };
    }
    if (mode === 'progressive' && activeFile) {
      return {
        src: activeFile.url,
        type: activeFile.mimeType as 'video/mp4' | 'video/webm',
      };
    }
    return undefined;
  }, [mode, streams, activeFile]);

  const iframeSrc = useMemo(() => {
    const base = getEmbedUrl({ ...video, instance: activeInstance });
    const start =
      seekRequest && mode === 'iframe'
        ? seekRequest.seconds
        : resumeTimeRef.current !== null
          ? Math.floor(resumeTimeRef.current)
          : null;
    if (start !== null && start > 0) {
      return `${base}?start=${Math.floor(start)}&autoplay=1`;
    }
    return base;
  }, [video, activeInstance, seekRequest, mode]);

  const chaptersTrackContent = useMemo(() => {
    const list = streams?.chapters ?? [];
    if (list.length === 0) return null;
    const duration = streams?.durationSeconds || video.durationSeconds || 0;
    const cues = list
      .map((ch, idx) => {
        const nextStart = list[idx + 1]?.timecode;
        const endTime = nextStart !== undefined ? nextStart : Math.max(duration, ch.timecode + 1);
        return { startTime: ch.timecode, endTime, text: ch.title };
      })
      .filter((c) => c.endTime > c.startTime);
    return cues.length > 0 ? JSON.stringify(cues) : null;
  }, [streams?.chapters, streams?.durationSeconds, video.durationSeconds]);

  const thumbnailsStoryboard = useMemo(() => {
    const board = streams?.storyboard;
    if (!board) return undefined;
    const cols = Math.floor(board.totalWidth / board.spriteWidth);
    const rows = Math.floor(board.totalHeight / board.spriteHeight);
    if (cols <= 0 || rows <= 0) return undefined;

    const maxDuration = streams?.durationSeconds || video.durationSeconds || Infinity;
    const tiles: Array<{ startTime: number; x: number; y: number }> = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const startTime = idx * board.spriteDuration;
        if (startTime >= maxDuration) break;
        tiles.push({
          startTime,
          x: c * board.spriteWidth,
          y: r * board.spriteHeight,
        });
      }
    }
    if (tiles.length === 0) return undefined;

    return {
      url: board.url,
      tileWidth: board.spriteWidth,
      tileHeight: board.spriteHeight,
      tiles,
    };
  }, [streams?.storyboard, streams?.durationSeconds, video.durationSeconds]);

  const showNativeInstanceMenu = instances.length >= 2 && Boolean(onSelectInstance);
  const showProgressiveQualityMenu =
    mode === 'progressive' && (streams?.progressiveFiles.length ?? 0) > 1;

  return (
    <div>
      <div className="voyage-player-wrap">
        {mode === 'loading' ? (
          <div className="voyage-player-loading" aria-label="Loading player">
            {video.thumbnailUrl && (
              <img src={video.thumbnailUrl} alt={video.title} referrerPolicy="no-referrer" />
            )}
            <div className="voyage-player-spinner" />
          </div>
        ) : mode === 'iframe' || !currentSrc ? (
          <iframe
            key={`iframe:${activeInstance}:${video.id}:${seekRequest?.nonce ?? 0}`}
            src={iframeSrc}
            title={video.title}
            allowFullScreen
            sandbox="allow-same-origin allow-scripts allow-popups allow-forms"
          />
        ) : (
          <MediaPlayer
            ref={playerRef}
            title={video.title}
            src={currentSrc}
            playsInline
            load="eager"
            onCanPlay={handleCanPlay}
            onPlaying={() => {
              hasPlayedRef.current = true;
              clearStallTimer();
            }}
            onPause={clearStallTimer}
            onWaiting={() => {
              armStallWatchdog('Slow buffering (>3.5s)');
            }}
            onError={handleError}
            onTimeUpdate={(detail) => {
              clearStallTimer();
              const sec = Math.floor(detail.currentTime);
              if (sec !== lastReportedTimeRef.current) {
                lastReportedTimeRef.current = sec;
                onTimeUpdate?.(detail.currentTime);
              }
            }}
          >
            <MediaProvider>
              {video.thumbnailUrl && (
                <Poster
                  className="vds-poster"
                  src={video.thumbnailUrl}
                  alt={video.title}
                />
              )}
              {(streams?.captions ?? []).map((cap) => (
                <Track
                  key={cap.language}
                  src={cap.url}
                  kind="subtitles"
                  label={cap.label}
                  lang={cap.language}
                />
              ))}
              {chaptersTrackContent && (
                <Track
                  key={`chapters:${activeInstance}:${video.id}`}
                  content={chaptersTrackContent}
                  kind="chapters"
                  type="json"
                  lang="en"
                  label="Chapters"
                  default
                />
              )}
            </MediaProvider>

            <DefaultVideoLayout
              icons={defaultLayoutIcons}
              thumbnails={thumbnailsStoryboard}
              slots={{
                settingsMenuItemsEnd:
                  showProgressiveQualityMenu || showNativeInstanceMenu ? (
                    <>
                      {showProgressiveQualityMenu && streams && (
                        <Menu.Root>
                          <DefaultMenuButton
                            label="Quality"
                            hint={activeFile?.label ?? 'Auto'}
                            Icon={defaultLayoutIcons.Menu.Settings}
                          />
                          <Menu.Content className="vds-menu-items">
                            <DefaultMenuRadioGroup
                              value={activeFile?.url ?? ''}
                              options={streams.progressiveFiles.map((f) => ({
                                label: f.label,
                                value: f.url,
                              }))}
                              onChange={handleProgressiveQualityChange}
                            />
                          </Menu.Content>
                        </Menu.Root>
                      )}

                      {showNativeInstanceMenu && (
                        <Menu.Root>
                          <DefaultMenuButton
                            label="Instance"
                            hint={activeInstance}
                            Icon={GlobeMenuIcon}
                          />
                          <Menu.Content className="vds-menu-items">
                            <DefaultMenuRadioGroup
                              value={activeInstance}
                              options={instances.map((host) => ({
                                label: host,
                                value: host,
                              }))}
                              onChange={handleInstanceSwitch}
                            />
                          </Menu.Content>
                        </Menu.Root>
                      )}
                    </>
                  ) : undefined,
              }}
            />
          </MediaPlayer>
        )}
      </div>

      {mode === 'iframe' ? (
        <div className="voyage-player-footer-bar">
          <span>
            Playing via {activeInstance} embedded player
            {fallbackReason ? ` · ${fallbackReason}` : ''}
            {instances.length >= 2 ? ` (${instances.length} instances available)` : ''}
          </span>
          {(manualIframe || fallbackReason) && (
            <button
              type="button"
              className="voyage-player-fallback-btn"
              onClick={() => {
                setFallbackReason(null);
                setManualIframe(false);
                setRetryNonce((n) => n + 1);
              }}
            >
              Try custom player
            </button>
          )}
        </div>
      ) : (
        <div className="voyage-player-footer-bar">
          <span>
            {activeInstance}
            {mode === 'hls' ? ' · HLS' : activeFile ? ` · ${activeFile.label}` : ''}
            {instances.length >= 2 ? ` · ${instances.length} instances in Settings` : ''}
          </span>
          <button
            type="button"
            className="voyage-player-fallback-btn"
            onClick={() => {
              clearStallTimer();
              capturePlaybackState();
              setFallbackReason(null);
              setManualIframe(true);
            }}
          >
            Use embedded player
          </button>
        </div>
      )}
    </div>
  );
}
