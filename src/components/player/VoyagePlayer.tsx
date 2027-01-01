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

const INITIAL_LOAD_TIMEOUT_MS = 10_000;
const STALL_PROMPT_MS = 5_000;
const STALL_FALLBACK_TIMEOUT_MS = 15_000;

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

const LOADER_PATH = 'M9 7L24 16L9 25Z';
const LOADER_SPLINES = Array(6).fill('.4 0 .2 1').join(';');

function VoyageLoader({
  label,
  thumbnailUrl,
  alt,
}: {
  label: string;
  thumbnailUrl?: string;
  alt?: string;
}) {
  const still =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <div className="voyage-player-loading" role="status" aria-label={label}>
      {thumbnailUrl && <img src={thumbnailUrl} alt={alt ?? ''} referrerPolicy="no-referrer" />}
      <span className="row">
        <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <g strokeWidth="2.5">
            {!still && (
              <animate
                attributeName="opacity"
                dur="0.6s"
                repeatCount="indefinite"
                values="1;0;0;1;1"
                keyTimes="0;0.15;0.45;0.667;1"
              />
            )}
            <path d="M9 7L24 16" stroke="#8fa8d6" />
            <path d="M24 16L9 25" stroke="#f28c45" />
            <path d="M9 25V7" stroke="#d5dbe8" />
          </g>
          {[0, 1, 2].map((i) =>
            still ? (
              <circle
                key={i}
                r="4"
                cx={[9, 24, 9][i]}
                cy={[7, 16, 25][i]}
                fill={['#8fa8d6', '#f28c45', '#fff'][i]}
              />
            ) : (
              <circle key={i} r="4" fill="#8fa8d6">
                <animateMotion
                  path={LOADER_PATH}
                  dur="1.8s"
                  begin={`-${i * 0.6}s`}
                  repeatCount="indefinite"
                  calcMode="spline"
                  keyPoints="0;.33;.33;.66;.66;1;1"
                  keyTimes="0;.22;.333;.553;.666;.886;1"
                  keySplines={LOADER_SPLINES}
                />
                <animate
                  attributeName="fill"
                  dur="1.8s"
                  begin={`-${i * 0.6}s`}
                  repeatCount="indefinite"
                  values="#8fa8d6;#fff;#f28c45;#f28c45;#fff;#fff;#fff;#fff;#8fa8d6;#8fa8d6"
                  keyTimes="0;.11;.22;.333;.443;.553;.666;.776;.886;1"
                />
              </circle>
            ),
          )}
        </svg>
        {label}
      </span>
    </div>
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
  const stallPromptTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastBufferedEndRef = useRef<number>(0);
  const hasPlayedRef = useRef<boolean>(false);

  const [mode, setMode] = useState<PlayerMode>('loading');
  const [streams, setStreams] = useState<ResolvedVideoStreams | null>(null);
  const [selectedFileUrl, setSelectedFileUrl] = useState<string>('');
  const [manualIframe, setManualIframe] = useState(false);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const [showEmbedPrompt, setShowEmbedPrompt] = useState(false);
  const [started, setStarted] = useState(false);
  const [stalled, setStalled] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [bezel, setBezel] = useState<{ kind: 'play' | 'pause'; nonce: number } | null>(null);
  const [speed, setSpeed] = useState(0);
  const bezelNonceRef = useRef(0);

  const triggerBezel = useCallback((kind: 'play' | 'pause') => {
    bezelNonceRef.current += 1;
    setBezel({ kind, nonce: bezelNonceRef.current });
  }, []);

  const clearStallTimer = useCallback(() => {
    if (stallTimerRef.current !== null) {
      clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
    if (stallPromptTimerRef.current !== null) {
      clearTimeout(stallPromptTimerRef.current);
      stallPromptTimerRef.current = null;
    }
    setShowEmbedPrompt(false);
  }, []);

  // Reset manual iframe override when picking a different video.
  useEffect(() => {
    clearStallTimer();
    hasPlayedRef.current = false;
    lastBufferedEndRef.current = 0;
    setManualIframe(false);
    setFallbackReason(null);
    setStarted(false);
    setStalled(false);
    setBezel(null);
    setSpeed(0);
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
    setStarted(false);
    setStalled(false);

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
      setStalled(false);
      setMode('iframe');
    },
    [mode, streams, capturePlaybackState, clearStallTimer],
  );

  const armStallWatchdog = useCallback(
    (kind: 'initial' | 'stall') => {
      if (mode !== 'hls' && mode !== 'progressive') return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (kind === 'stall' && playerRef.current?.paused) return;
      if (stallTimerRef.current !== null) return;

      const timeoutMs = kind === 'initial' ? INITIAL_LOAD_TIMEOUT_MS : STALL_FALLBACK_TIMEOUT_MS;
      const reason =
        kind === 'initial' ? 'Slow loading (>10s)' : 'Slow buffering (>15s)';

      if (kind === 'stall') {
        stallPromptTimerRef.current = setTimeout(() => {
          stallPromptTimerRef.current = null;
          setShowEmbedPrompt(true);
        }, STALL_PROMPT_MS);
      }

      stallTimerRef.current = setTimeout(() => {
        stallTimerRef.current = null;
        if (stallPromptTimerRef.current !== null) {
          clearTimeout(stallPromptTimerRef.current);
          stallPromptTimerRef.current = null;
        }
        setShowEmbedPrompt(false);
        triggerFallback(reason);
      }, timeoutMs);
    },
    [mode, triggerFallback],
  );

  const handleProgress = useCallback(() => {
    const buffered = playerRef.current?.state.buffered;
    if (!buffered || buffered.length === 0) return;
    let total = 0;
    for (let i = 0; i < buffered.length; i++) {
      total += buffered.end(i) - buffered.start(i);
    }
    if (total > lastBufferedEndRef.current) {
      lastBufferedEndRef.current = total;
      if (stallTimerRef.current !== null) {
        const wasStall = hasPlayedRef.current;
        clearStallTimer();
        armStallWatchdog(wasStall ? 'stall' : 'initial');
      }
    }
  }, [clearStallTimer, armStallWatchdog]);

  // Clear stall timers when tab is hidden.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) clearStallTimer();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [clearStallTimer]);

  const handleCanPlay = useCallback(() => {
    clearStallTimer();
    setStarted(true);
    setStalled(false);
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
    setStalled(false);
    triggerFallback('Direct playback failed');
  }, [triggerFallback]);

  // Arm initial load watchdog whenever entering HLS or progressive playback.
  useEffect(() => {
    if (mode !== 'hls' && mode !== 'progressive') {
      clearStallTimer();
      return;
    }
    hasPlayedRef.current = false;
    lastBufferedEndRef.current = 0;
    armStallWatchdog('initial');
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
        {mode === 'iframe' ? (
          <iframe
            key={`iframe:${activeInstance}:${video.id}:${seekRequest?.nonce ?? 0}`}
            src={iframeSrc}
            title={video.title}
            allowFullScreen
            sandbox="allow-same-origin allow-scripts allow-popups allow-forms"
          />
        ) : (
          currentSrc && (
            <MediaPlayer
              ref={playerRef}
              title={video.title}
              src={currentSrc}
              playsInline
              load="eager"
              onCanPlay={handleCanPlay}
              onPlay={() => {
                triggerBezel('play');
              }}
              onPlaying={() => {
                hasPlayedRef.current = true;
                setStalled(false);
                clearStallTimer();
              }}
              onPause={() => {
                clearStallTimer();
                setStalled(false);
                if (hasPlayedRef.current) triggerBezel('pause');
              }}
              onWaiting={() => {
                setStalled(true);
                armStallWatchdog(hasPlayedRef.current ? 'stall' : 'initial');
              }}
              onSeeked={() => {
                setStalled(false);
                clearStallTimer();
              }}
            onProgress={handleProgress}
              onError={handleError}
              onHlsInstance={(hls) => {
                type FragLoadedData = {
                  frag: { stats: { loaded: number; loading: { start: number; end: number } } };
                };
                const hlsAny = hls as unknown as {
                  on: (event: string, cb: (_: unknown, data: FragLoadedData) => void) => void;
                };
                hlsAny.on('hlsFragLoaded', (_, { frag }) => {
                  const { loaded, loading } = frag.stats;
                  const secs = (loading.end - loading.start) / 1000;
                  if (secs > 0) setSpeed(loaded / secs);
                });
              }}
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
              noGestures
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

            <div
              className="voyage-player-hitarea"
              onClick={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                const player = playerRef.current;
                if (!player) return;
                if (player.state.paused) {
                  void player.play().catch(() => {
                    // Ignore aborted play() when paused quickly or blocked by autoplay policy
                  });
                } else {
                  player.pause();
                }
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                const player = playerRef.current;
                if (!player) return;
                setBezel(null);
                if (player.state.fullscreen) {
                  void player.exitFullscreen().catch(() => {});
                } else {
                  void player.enterFullscreen().catch(() => {});
                }
              }}
            />

            {showEmbedPrompt && (
              <div className="voyage-player-stall-prompt">
                <span>Buffering slowly…</span>
                <button
                  type="button"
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

            {bezel && (
              <div
                key={bezel.nonce}
                className="voyage-player-bezel"
                aria-hidden="true"
                onAnimationEnd={() => setBezel(null)}
              >
                {bezel.kind === 'play' ? (
                  <svg viewBox="0 0 24 24" width="36" height="36" fill="currentColor">
                    <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="36" height="36" fill="currentColor">
                    <rect x="6" y="5" width="4.5" height="14" rx="1" />
                    <rect x="13.5" y="5" width="4.5" height="14" rx="1" />
                  </svg>
                )}
              </div>
            )}
            {started && stalled && <VoyageLoader label="Loading…" />}
            <div className="voyage-hud">
              <span>
                {activeInstance}
                {mode === 'hls' ? ' · HLS' : activeFile ? ` · ${activeFile.label}` : ''}
              </span>
              {speed > 0 && <span>↓ {(speed / 1e6).toFixed(1)} MB/s</span>}
            </div>
          </MediaPlayer>
          )
        )}
        {mode !== 'iframe' && !started && (
          <VoyageLoader
            label={streams && currentSrc ? 'Loading…' : 'Fetching video…'}
            thumbnailUrl={video.thumbnailUrl}
            alt={video.title}
          />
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
            {instances.length >= 2 ? `${instances.length} instances in Settings` : ''}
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
