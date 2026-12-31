import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  searchChannels,
  type ChannelRef,
  type ChannelSummary,
} from './api/channels';
import {
  clearSearchCache,
  getActiveCapabilities,
  isLikelyUrl,
  parsePeerTubeVideoUrl,
  resolvePeerTubeVideoByUrl,
  searchVideos,
  settingsSignature,
  type VideoItem,
} from './api/voyageClient';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { VideoCard } from './components/VideoCard';
import { WatchView } from './components/WatchView';
import { ChannelResultCard } from './components/ChannelResultCard';
import { ChannelView } from './components/ChannelView';
import { FilterPanel } from './components/FilterPanel';
import { SettingsPage } from './components/SettingsPage';
import {
  applyClientFilters,
  applyClientSort,
  useFilters,
  type ClientSortOption,
} from './filters';
import { loadSettings, saveSettings, type VoyageSettings } from './settings';
import { useTheme } from './theme';

const PAGE_SIZE = 24;

export function App() {
  const {
    state,
    update,
    clear,
    reset,
    chips,
    activeCount,
    cacheKey,
    searchQuery,
  } = useFilters();

  const { mode, setMode, themeId, setThemeId } = useTheme();
  const [settings, setSettings] = useState<VoyageSettings>(() => loadSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [matchNotice, setMatchNotice] = useState<{
    kind: 'exact' | 'nearest';
    text: string;
  } | null>(null);
  const [pageSort, setPageSort] = useState<ClientSortOption | ''>('');
  const [batchInput, setBatchInput] = useState(String(PAGE_SIZE));
  const [perRowInput, setPerRowInput] = useState('4');
  const [appliedPerRow, setAppliedPerRow] = useState(4);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [selectedVideo, setSelectedVideo] = useState<VideoItem | null>(null);
  const [selectedChannel, setSelectedChannel] = useState<{
    ref: ChannelRef;
    summary?: ChannelSummary | null;
  } | null>(null);
  const [matchedChannel, setMatchedChannel] = useState<ChannelSummary | null>(null);
  const [matchedChannels, setMatchedChannels] = useState<ChannelSummary[]>([]);
  const [channelHasMore, setChannelHasMore] = useState(false);
  const [channelNextStart, setChannelNextStart] = useState(0);
  const [channelLoadingMore, setChannelLoadingMore] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [clearedByUser, setClearedByUser] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const capabilities = useMemo(
    () => getActiveCapabilities(settings, String(state.q)),
    [settings, state.q],
  );

  const settingsKey = useMemo(() => settingsSignature(settings), [settings]);

  const handleUpdateSettings = useCallback((next: VoyageSettings) => {
    saveSettings(next);
    setSettings(next);
    clearSearchCache();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const raw = parseInt(batchInput, 10);
    const maxSize = capabilities.maxPageSize;
    const activeSize =
      !Number.isNaN(raw) && raw > 0 ? Math.min(maxSize, raw) : Math.min(maxSize, PAGE_SIZE);

    setLoading(true);
    setError(null);
    setWarnings([]);
    setMatchNotice(null);
    setMatchedChannel(null);
    setMatchedChannels([]);
    setChannelHasMore(false);
    setChannelNextStart(0);
    setChannelLoadingMore(false);
    setPageSort('');
    setClearedByUser(false);

    const rawQuery = (searchQuery.q ?? '').trim();
    if (rawQuery && !isLikelyUrl(rawQuery)) {
      searchChannels(rawQuery, settings, { signal: controller.signal })
        .then((res) => {
          if (!controller.signal.aborted) {
            setMatchedChannel(res.channels[0] ?? null);
            setMatchedChannels(res.channels);
            setChannelHasMore(res.hasMore && res.channels.length === 0);
            setChannelNextStart(res.nextStart);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setMatchedChannel(null);
            setMatchedChannels([]);
            setChannelHasMore(false);
          }
        });
    }
    const run = async () => {
      if (rawQuery && isLikelyUrl(rawQuery)) {
        const parsed = parsePeerTubeVideoUrl(rawQuery);
        if (parsed) {
          const resolved = await resolvePeerTubeVideoByUrl(rawQuery, {
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          if (resolved) {
            setVideos([resolved.video]);
            setTotal(1);
            setHasMore(false);
            setMatchNotice({
              kind: 'exact',
              text: `Exact match for pasted PeerTube URL (${resolved.parsed.instance})`,
            });
            return;
          }
          // Format matched, but origin fetch failed — search by extracted ID for nearest entries.
          const fallback = await searchVideos(
            settings,
            { ...searchQuery, q: parsed.id, page: 1, size: activeSize, signal: controller.signal },
            { cacheKey: `${cacheKey}&fallback=${parsed.id}&size=${activeSize}`, bypassCache: refreshNonce > 0 },
          );
          if (controller.signal.aborted) return;
          setVideos((fallback.videos ?? []).slice(0, activeSize));
          setTotal(fallback.total ?? 0);
          setHasMore(Boolean(fallback.hasMore));
          setWarnings(fallback.warnings ?? []);
          setMatchNotice({
            kind: 'nearest',
            text: `Could not load that URL directly from ${parsed.instance} — showing closest matches.`,
          });
          return;
        }

        // Unrecognized URL format — fall back to normal search so user still sees best matches.
        const fallback = await searchVideos(
          settings,
          { ...searchQuery, page: 1, size: activeSize, signal: controller.signal },
          { cacheKey: `${cacheKey}&size=${activeSize}`, bypassCache: refreshNonce > 0 },
        );
        if (controller.signal.aborted) return;
        setVideos((fallback.videos ?? []).slice(0, activeSize));
        setTotal(fallback.total ?? 0);
        setHasMore(Boolean(fallback.hasMore));
        setWarnings(fallback.warnings ?? []);
        setMatchNotice({
          kind: 'nearest',
          text: 'URL format not recognized as a single PeerTube video — showing closest matches.',
        });
        return;
      }

      const data = await searchVideos(
        settings,
        { ...searchQuery, page: 1, size: activeSize, signal: controller.signal },
        { cacheKey: `${cacheKey}&size=${activeSize}`, bypassCache: refreshNonce > 0 },
      );
      if (controller.signal.aborted) return;
      setVideos((data.videos ?? []).slice(0, activeSize));
      setTotal(data.total ?? 0);
      setHasMore(Boolean(data.hasMore));
      setWarnings(data.warnings ?? []);
    };

    run()
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Failed to load videos');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [cacheKey, settingsKey, refreshNonce]);

  const handleLoadMore = () => {
    if (loadingMore) return;
    const rawRow = parseInt(perRowInput, 10);
    const nextRow = Number.isNaN(rawRow) || rawRow < 1 ? 4 : Math.min(8, rawRow);
    setPerRowInput(String(nextRow));
    setAppliedPerRow(nextRow);

    const maxSize = capabilities.maxPageSize;
    const raw = parseInt(batchInput, 10);
    const targetCount = Number.isNaN(raw) ? PAGE_SIZE : Math.max(0, Math.min(maxSize, raw));
    setBatchInput(String(targetCount));

    if (targetCount === 0) {
      setVideos([]);
      setClearedByUser(true);
      return;
    }

    setClearedByUser(false);

    if (targetCount <= videos.length) {
      setVideos((prev) => prev.slice(0, targetCount));
      return;
    }

    setLoadingMore(true);
    setError(null);

    searchVideos(
      settings,
      { ...searchQuery, page: 1, size: targetCount },
      { cacheKey: `${cacheKey}&size=${targetCount}` },
    )
      .then((data) => {
        setVideos((data.videos ?? []).slice(0, targetCount));
        setTotal(data.total ?? total);
        setHasMore(Boolean(data.hasMore));
        setWarnings(data.warnings ?? []);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Failed to load videos');
      })
      .finally(() => {
        setLoadingMore(false);
      });
  };

  const filteredVideos = useMemo(
    () =>
      matchNotice?.kind === 'exact'
        ? videos
        : applyClientSort(applyClientFilters(videos, state), pageSort),
    [videos, state, matchNotice, pageSort],
  );

  const loadedInstances = useMemo(
    () => Array.from(new Set(videos.map((v) => v.instance))).sort(),
    [videos],
  );

  const handleSearchMoreChannels = () => {
    const rawQuery = (searchQuery.q ?? '').trim();
    if (!rawQuery || channelLoadingMore) return;
    setChannelLoadingMore(true);
    searchChannels(rawQuery, settings, { startOffset: channelNextStart, maxBatches: 2 })
      .then((res) => {
        if (res.channels.length > 0) {
          setMatchedChannel((prev) => prev ?? res.channels[0]);
          setMatchedChannels((prev) => {
            const seen = new Set(prev.map((c) => `${c.host}:${c.handle}`));
            return [...prev, ...res.channels.filter((c) => !seen.has(`${c.host}:${c.handle}`))];
          });
          setChannelHasMore(res.hasMore);
          setChannelNextStart(res.nextStart);
        } else {
          setChannelHasMore(res.hasMore);
          setChannelNextStart(res.nextStart);
        }
      })
      .catch(() => {
        setChannelHasMore(false);
      })
      .finally(() => {
        setChannelLoadingMore(false);
      });
  };

  const handleSearch = (nextQuery: string) => {
    setSelectedVideo(null);
    setSelectedChannel(null);
    update({ q: nextQuery }, true);
  };

  const handleGoHome = () => {
    setSelectedVideo(null);
    setSelectedChannel(null);
    update({ q: '', feed: '' }, false);
    reset();
  };

  if (settingsOpen) {
    return (
      <SettingsPage
        settings={settings}
        onChangeSettings={handleUpdateSettings}
        mode={mode}
        onChangeMode={setMode}
        themeId={themeId}
        onChangeThemeId={setThemeId}
        onBack={() => setSettingsOpen(false)}
      />
    );
  }

  return (
    <div className="app-shell">
      <Header
        query={String(state.q)}
        sidebarOpen={!sidebarCollapsed && selectedVideo === null}
        showSidebarToggle={selectedVideo === null}
        videos={videos}
        settings={settings}
        onOpenSettings={() => setSettingsOpen(true)}
        onSearch={handleSearch}
        onGoHome={handleGoHome}
        onRefresh={() => {
          const rawRow = parseInt(perRowInput, 10);
          const nextRow = Number.isNaN(rawRow) || rawRow < 1 ? 4 : Math.min(8, rawRow);
          setPerRowInput(String(nextRow));
          setAppliedPerRow(nextRow);
          clearSearchCache();
          setRefreshNonce((n) => n + 1);
        }}
        onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
      />

      <div className="app-body">
        <Sidebar
          collapsed={sidebarCollapsed}
          hidden={selectedVideo !== null}
          activeCat={String(state.cat)}
          activeFeed={String(state.feed)}
          hasQuery={Boolean(String(state.q).trim())}
          onHome={handleGoHome}
          onLatest={() => {
            setSelectedVideo(null);
            setSelectedChannel(null);
            update({ q: '', feed: 'latest', cat: '', sort: '' });
          }}
          onAllVideos={() => {
            setSelectedVideo(null);
            setSelectedChannel(null);
            update({ q: '', feed: 'all', cat: '', sort: '', lang: '' });
          }}
          onSelectCategory={(cat) => {
            setSelectedVideo(null);
            setSelectedChannel(null);
            update({ q: '', cat, feed: '', sort: '' });
          }}
        />

        <main className="main-content">
          {error && (
            <div className="error-msg">
              <div>{error}</div>
              <div className="error-actions">
                <button
                  type="button"
                  className="settings-small-btn"
                  onClick={() => setRefreshNonce((n) => n + 1)}
                >
                  Retry
                </button>
                {!state.q && !settings.useDirectFederationBrowse && (
                  <button
                    type="button"
                    className="settings-small-btn"
                    onClick={() =>
                      handleUpdateSettings({ ...settings, useDirectFederationBrowse: true })
                    }
                  >
                    Try Direct Federation
                  </button>
                )}
                {settings.useDirectFederationBrowse && !state.q && (
                  <button
                    type="button"
                    className="settings-small-btn"
                    onClick={() =>
                      handleUpdateSettings({ ...settings, useDirectFederationBrowse: false })
                    }
                  >
                    Try Sepia Search
                  </button>
                )}
              </div>
            </div>
          )}

          {!error && matchNotice && !selectedVideo && (
            <div
              className={`match-banner ${matchNotice.kind === 'nearest' ? 'nearest' : ''}`}
              role="status"
            >
              {matchNotice.text}
            </div>
          )}

          {!error && warnings.length > 0 && (
            <div className="warning-banner" role="status">
              Partial results — {warnings.join(', ')}.
            </div>
          )}

          {selectedVideo ? (
            <WatchView
              video={selectedVideo}
              related={filteredVideos}
              settings={settings}
              onSelectVideo={setSelectedVideo}
              onOpenChannel={(ref) => {
                setSelectedVideo(null);
                setSelectedChannel({ ref });
              }}
              onTagSearch={handleSearch}
              onBack={() => setSelectedVideo(null)}
            />
          ) : selectedChannel ? (
            <ChannelView
              channelRef={selectedChannel.ref}
              initialChannel={selectedChannel.summary ?? null}
              onSelectVideo={(v) => setSelectedVideo(v)}
              onBack={() => setSelectedChannel(null)}
            />
          ) : (
            <>
              <FilterPanel
                state={state}
                activeCount={activeCount}
                chips={chips}
                loadedInstances={loadedInstances}
                capabilities={capabilities}
                pageSort={pageSort}
                onPageSortChange={setPageSort}
                onUpdate={update}
                onClear={clear}
                onReset={reset}
              />

              {(() => {
                const searchType = state.q ? String(state.type || 'all') : 'all';
                const showChannels = searchType === 'all' || searchType === 'channels';
                const showVideos = searchType === 'all' || searchType === 'videos';
                const visibleChannels =
                  searchType === 'channels'
                    ? matchedChannels
                    : matchedChannel
                      ? [matchedChannel]
                      : [];

                return (
                  <>
                    {!loading && showChannels && visibleChannels.map((ch) => (
                      <ChannelResultCard
                        key={`${ch.host}:${ch.handle}`}
                        channel={ch}
                        onOpenChannel={(c) =>
                          setSelectedChannel({
                            ref: { host: c.host, handle: c.handle, displayName: c.displayName },
                            summary: c,
                          })
                        }
                      />
                    ))}

                    {!loading && showChannels && visibleChannels.length === 0 && channelHasMore && (
                      <div style={{ marginBottom: 14 }}>
                        <button
                          type="button"
                          className="settings-small-btn"
                          onClick={handleSearchMoreChannels}
                          disabled={channelLoadingMore}
                        >
                          {channelLoadingMore ? 'Searching channels...' : 'Search more channels'}
                        </button>
                      </div>
                    )}

                    {!loading && searchType === 'channels' && visibleChannels.length === 0 && !channelHasMore && (
                      <div className="status-msg">No channels matched your search.</div>
                    )}

                    {showVideos && (loading ? (
                <div className="video-grid" aria-label="Loading videos">
                  {Array.from({ length: 12 }).map((_, i) => (
                    <div key={i} className="skeleton-card" aria-hidden="true">
                      <div className="skeleton-thumb" />
                      <div className="skeleton-line" style={{ width: '88%' }} />
                      <div className="skeleton-line" style={{ width: '55%' }} />
                    </div>
                  ))}
                </div>
              ) : filteredVideos.length === 0 ? (
                <>
                  <div className="status-msg">
                    {clearedByUser ? (
                      'You have cleared all of the videos. Enter the number of videos you want to see on this page and click Load.'
                    ) : (
                      <>
                        No videos matched your current filters.{' '}
                        {activeCount > 0 && (
                          <button
                            type="button"
                            className="chips-clear"
                            onClick={reset}
                          >
                            Clear filters
                          </button>
                        )}
                      </>
                    )}
                  </div>
                  {clearedByUser && (hasMore || total > 0) && (
                    <div className="load-more-wrap">
                      <div className="load-more-status">
                        Showing 0 of {total.toLocaleString()} videos
                      </div>
                      <div className="load-more-controls">
                        <button
                          type="button"
                          className="load-more-btn"
                          onClick={handleLoadMore}
                          disabled={loadingMore}
                        >
                          {loadingMore ? 'Loading...' : 'Load'}
                        </button>
                        <label className="load-more-count">
                          <span>Count</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={batchInput}
                            onChange={(e) => setBatchInput(e.target.value.replace(/\D/g, ''))}
                            onBlur={() => {
                              const raw = parseInt(batchInput, 10);
                              const clamped = Number.isNaN(raw)
                                ? PAGE_SIZE
                                : Math.max(0, Math.min(capabilities.maxPageSize, raw));
                              setBatchInput(String(clamped));
                            }}
                            aria-label="Number of videos to display"
                          />
                        </label>
                        <label className="load-more-count">
                          <span>Per row</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={perRowInput}
                            onChange={(e) => setPerRowInput(e.target.value.replace(/\D/g, ''))}
                            onBlur={() => {
                              const raw = parseInt(perRowInput, 10);
                              const clamped = Number.isNaN(raw) || raw < 1 ? 4 : Math.min(8, raw);
                              setPerRowInput(String(clamped));
                            }}
                            aria-label="Videos per row"
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div
                    className="video-grid"
                    style={{
                      ['--cols' as string]: appliedPerRow,
                    }}
                  >
                    {filteredVideos.map((video) => (
                      <VideoCard
                        key={`${video.instance}:${video.id}`}
                        video={video}
                        onSelect={setSelectedVideo}
                      />
                    ))}
                  </div>

                  {(hasMore || videos.length < total) && (
                    <div className="load-more-wrap">
                      <div className="load-more-status">
                        Showing {filteredVideos.length.toLocaleString()} of {total.toLocaleString()} videos
                      </div>
                      <div className="load-more-controls">
                        <button
                          type="button"
                          className="load-more-btn"
                          onClick={handleLoadMore}
                          disabled={loadingMore}
                        >
                          {loadingMore ? 'Loading...' : 'Load'}
                        </button>
                        <label className="load-more-count">
                          <span>Count</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={batchInput}
                            onChange={(e) => setBatchInput(e.target.value.replace(/\D/g, ''))}
                            onBlur={() => {
                              const raw = parseInt(batchInput, 10);
                              const clamped = Number.isNaN(raw)
                                ? PAGE_SIZE
                                : Math.max(0, Math.min(capabilities.maxPageSize, raw));
                              setBatchInput(String(clamped));
                            }}
                            aria-label="Number of videos to display"
                          />
                        </label>
                        <label className="load-more-count">
                          <span>Per row</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={perRowInput}
                            onChange={(e) => setPerRowInput(e.target.value.replace(/\D/g, ''))}
                            onBlur={() => {
                              const raw = parseInt(perRowInput, 10);
                              const clamped = Number.isNaN(raw) || raw < 1 ? 4 : Math.min(8, raw);
                              setPerRowInput(String(clamped));
                            }}
                            aria-label="Videos per row"
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </>
              ))}
                  </>
                );
              })()}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
