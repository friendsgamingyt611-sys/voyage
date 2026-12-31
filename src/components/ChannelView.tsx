import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  fetchChannelDetails,
  fetchChannelPlaylists,
  fetchChannelVideos,
  formatCompactCount,
  type ChannelPlaylist,
  type ChannelRef,
  type ChannelSummary,
} from '../api/channels';
import type { VideoItem } from '../api/voyageClient';
import { VideoCard } from './VideoCard';

type ChannelTab = 'videos' | 'live' | 'playlists' | 'about';
type ChannelSort = '-publishedAt' | 'publishedAt' | '-views' | '-likes';

interface ChannelViewProps {
  channelRef: ChannelRef;
  initialChannel?: ChannelSummary | null;
  onSelectVideo: (video: VideoItem) => void;
  onBack: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

const dateFmt = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export function ChannelView({
  channelRef,
  initialChannel = null,
  onSelectVideo,
  onBack,
}: ChannelViewProps) {
  const { host, handle } = channelRef;
  const [channel, setChannel] = useState<ChannelSummary | null>(initialChannel);
  const [tab, setTab] = useState<ChannelTab>('videos');
  const [sort, setSort] = useState<ChannelSort>('-publishedAt');
  const [bioExpanded, setBioExpanded] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [bannerError, setBannerError] = useState(false);

  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [videosTotal, setVideosTotal] = useState(0);
  const [videosLoading, setVideosLoading] = useState(false);
  const [videosError, setVideosError] = useState<string | null>(null);
  const [batchInput, setBatchInput] = useState('24');
  const [perRowInput, setPerRowInput] = useState('4');
  const [appliedPerRow, setAppliedPerRow] = useState(4);
  const [loadingMore, setLoadingMore] = useState(false);

  const [liveVideos, setLiveVideos] = useState<VideoItem[]>([]);
  const [liveLoading, setLiveLoading] = useState(false);

  const [playlists, setPlaylists] = useState<ChannelPlaylist[]>([]);
  const [playlistsLoading, setPlaylistsLoading] = useState(false);

  useEffect(() => {
    setTab('videos');
    setBioExpanded(false);
    setAvatarError(false);
    setBannerError(false);

    const controller = new AbortController();
    fetchChannelDetails(host, handle, controller.signal)
      .then((details) => {
        if (!controller.signal.aborted && details) {
          setChannel(details);
        }
      })
      .catch(() => {
        // Keep initialChannel fallback
      });

    return () => controller.abort();
  }, [host, handle]);

  useEffect(() => {
    if (tab !== 'videos') return;
    const controller = new AbortController();
    setVideosLoading(true);
    setVideosError(null);

    fetchChannelVideos(host, handle, {
      sort,
      isLive: false,
      count: 24,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setVideos(res.videos);
        setVideosTotal(res.total);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setVideosError(err instanceof Error ? err.message : 'Failed to load videos');
      })
      .finally(() => {
        if (!controller.signal.aborted) setVideosLoading(false);
      });

    return () => controller.abort();
  }, [host, handle, tab, sort]);

  useEffect(() => {
    if (tab !== 'live') return;
    const controller = new AbortController();
    setLiveLoading(true);

    fetchChannelVideos(host, handle, {
      sort: '-publishedAt',
      isLive: true,
      count: 24,
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) setLiveVideos(res.videos);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLiveVideos([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLiveLoading(false);
      });

    return () => controller.abort();
  }, [host, handle, tab]);

  useEffect(() => {
    if (tab !== 'playlists') return;
    const controller = new AbortController();
    setPlaylistsLoading(true);

    fetchChannelPlaylists(host, handle, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setPlaylists(list);
      })
      .catch(() => {
        if (!controller.signal.aborted) setPlaylists([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setPlaylistsLoading(false);
      });

    return () => controller.abort();
  }, [host, handle, tab]);

  const handleLoadVideos = async () => {
    const rawRow = parseInt(perRowInput, 10);
    const nextRow = Number.isNaN(rawRow) || rawRow < 1 ? 4 : Math.min(8, rawRow);
    setPerRowInput(String(nextRow));
    setAppliedPerRow(nextRow);

    const raw = parseInt(batchInput, 10);
    const maxTotal = videosTotal > 0 ? videosTotal : 1000;
    const targetCount = Number.isNaN(raw) ? 24 : Math.max(0, Math.min(maxTotal, raw));
    setBatchInput(String(targetCount));

    if (targetCount === 0) {
      setVideos([]);
      return;
    }
    if (targetCount <= videos.length) {
      setVideos((prev) => prev.slice(0, targetCount));
      return;
    }

    setLoadingMore(true);
    setVideosError(null);
    const MAX_COMFORTABLE_BATCH = 50;
    try {
      let nextList = [...videos];
      let latestTotal = videosTotal;

      // Fetch only the delta in comfortable chunks and render each chunk as it arrives.
      while (nextList.length < targetCount) {
        const remaining = targetCount - nextList.length;
        const needed = Math.min(MAX_COMFORTABLE_BATCH, remaining);
        const res = await fetchChannelVideos(host, handle, {
          sort,
          isLive: false,
          start: nextList.length,
          count: needed,
        });
        latestTotal = res.total;
        if (res.videos.length === 0) break;

        const seen = new Set(nextList.map((v) => `${v.instance}:${v.id}`));
        const added = res.videos.filter((v) => !seen.has(`${v.instance}:${v.id}`));
        if (added.length === 0) break;

        nextList = [...nextList, ...added].slice(0, targetCount);
        setVideos(nextList);
        setVideosTotal(latestTotal);
        if (nextList.length >= latestTotal) break;
      }
    } catch (err) {
      setVideosError(err instanceof Error ? err.message : 'Failed to load videos');
    } finally {
      setLoadingMore(false);
    }
  };

  const displayName = channel?.displayName ?? channelRef.displayName ?? handle;
  const channelUrl = channel?.url ?? `https://${host}/c/${encodeURIComponent(handle)}`;
  const description = channel?.description ?? '';
  const hasLongBio = description.length > 160;
  const shortBio = hasLongBio ? `${description.slice(0, 160).trim()}...` : description;

  const metaParts = [`@${handle}@${host}`];
  if (channel?.followersCount !== null && channel?.followersCount !== undefined) {
    metaParts.push(`${formatCompactCount(channel.followersCount)} followers`);
  }
  if (channel?.videosCount !== null && channel?.videosCount !== undefined) {
    metaParts.push(`${channel.videosCount.toLocaleString()} videos`);
  }

  return (
    <div className="channel-page">
      <div className="channel-page-topbar">
        <button type="button" className="back-btn" onClick={onBack}>
          ← Back to results
        </button>
        <span className="channel-page-host">{host}</span>
      </div>

      <div className="channel-banner">
        {channel?.bannerUrl && !bannerError ? (
          <img
            src={channel.bannerUrl}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setBannerError(true)}
          />
        ) : (
          <div className="channel-banner-fallback" aria-hidden="true" />
        )}
      </div>

      <div className="channel-header">
        <div className="channel-page-avatar" aria-hidden="true">
          {channel?.avatarUrl && !avatarError ? (
            <img
              src={channel.avatarUrl}
              alt={displayName}
              referrerPolicy="no-referrer"
              onError={() => setAvatarError(true)}
            />
          ) : (
            <span className="channel-avatar-fallback">{getInitials(displayName)}</span>
          )}
        </div>

        <div className="channel-header-body">
          <div className="channel-header-top">
            <div className="channel-header-titles">
              <h1 className="channel-page-title">{displayName}</h1>
              <p className="channel-page-meta">{metaParts.join(' · ')}</p>
            </div>

            <div className="channel-follow-col">
              <a
                className="channel-follow-btn"
                href={channelUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Follow
              </a>
              <span className="channel-at-host">
                at{' '}
                <a href={channelUrl} target="_blank" rel="noopener noreferrer">
                  {host}
                </a>
              </span>
            </div>
          </div>

          {description && (
            <div className="channel-bio">
              <span>{bioExpanded ? description : shortBio}</span>
              {hasLongBio && (
                <button
                  type="button"
                  className="channel-bio-toggle"
                  onClick={() => setBioExpanded((x) => !x)}
                >
                  {bioExpanded ? 'Show less' : 'more'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="channel-tabs" role="tablist" aria-label="Channel sections">
        {(['videos', 'live', 'playlists', 'about'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className={`channel-tab-btn${tab === t ? ' is-active' : ''}`}
            onClick={() => setTab(t)}
          >
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {tab === 'videos' && (
        <div className="channel-tab-panel">
          <div className="channel-videos-bar">
            <span className="channel-count-note">
              {videosTotal > 0 ? `Showing ${videos.length} of ${videosTotal.toLocaleString()} videos` : ''}
            </span>
            <select
              className="page-sort-select"
              value={sort}
              onChange={(e) => setSort(e.target.value as ChannelSort)}
              aria-label="Sort channel videos"
            >
              <option value="-publishedAt">Newest</option>
              <option value="publishedAt">Oldest</option>
              <option value="-views">Most viewed</option>
              <option value="-likes">Most liked</option>
            </select>
          </div>

          {videosLoading ? (
            <div className="video-grid" aria-label="Loading channel videos">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="skeleton-card" aria-hidden="true">
                  <div className="skeleton-thumb" />
                  <div className="skeleton-line" style={{ width: '88%' }} />
                  <div className="skeleton-line" style={{ width: '55%' }} />
                </div>
              ))}
            </div>
          ) : videosError ? (
            <div className="status-msg">Could not load videos from {host}.</div>
          ) : videos.length === 0 ? (
            <div className="status-msg">No videos found on this channel.</div>
          ) : (
            <>
              <div
                className="video-grid"
                style={{
                  ['--cols' as string]: appliedPerRow,
                }}
              >
                {videos.map((v) => (
                  <VideoCard
                    key={`${v.instance}:${v.id}`}
                    video={v}
                    onSelect={onSelectVideo}
                  />
                ))}
              </div>
              <div className="load-more-wrap">
                <div className="load-more-status">
                  Showing {videos.length} of {videosTotal.toLocaleString()} videos
                </div>
                <div className="load-more-controls">
                  <button
                    type="button"
                    className="load-more-btn"
                    onClick={handleLoadVideos}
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
                        const maxTotal = videosTotal > 0 ? videosTotal : 1000;
                        const clamped = Number.isNaN(raw) ? 24 : Math.max(0, Math.min(maxTotal, raw));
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
            </>
          )}
        </div>
      )}

      {tab === 'live' && (
        <div className="channel-tab-panel">
          {liveLoading ? (
            <div className="status-msg">Loading live streams...</div>
          ) : liveVideos.length === 0 ? (
            <div className="status-msg">No live or upcoming streams on this channel.</div>
          ) : (
            <div className="video-grid">
              {liveVideos.map((v) => (
                <VideoCard
                  key={`${v.instance}:${v.id}`}
                  video={v}
                  onSelect={onSelectVideo}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'playlists' && (
        <div className="channel-tab-panel">
          {playlistsLoading ? (
            <div className="status-msg">Loading playlists...</div>
          ) : playlists.length === 0 ? (
            <div className="status-msg">No public playlists on this channel.</div>
          ) : (
            <div className="video-grid">
              {playlists.map((p) => (
                <a
                  key={p.id}
                  href={p.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="channel-playlist-card"
                >
                  <div className="thumb-wrap">
                    {p.thumbnailUrl ? (
                      <img src={p.thumbnailUrl} alt={p.displayName} loading="lazy" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="thumb-fallback" aria-hidden="true">Playlist</div>
                    )}
                    <span className="duration-badge">{p.videosLength} videos</span>
                  </div>
                  <h3 className="video-title">{p.displayName}</h3>
                  <div className="video-meta">
                    <span>Updated {dateFmt.format(new Date(p.updatedAt))}</span>
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'about' && (
        <div className="channel-about-grid">
          <div className="channel-about-card">
            <h2>Description</h2>
            {description ? (
              <div className="channel-about-md">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{description}</ReactMarkdown>
              </div>
            ) : (
              <p className="channel-about-empty">No description provided.</p>
            )}
            {channel?.support && (
              <div className="channel-about-support">
                <h3>Support</h3>
                <div className="channel-about-md">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{channel.support}</ReactMarkdown>
                </div>
              </div>
            )}
          </div>

          <div className="channel-about-card channel-details-list">
            <h2>Details</h2>
            <div><span>Instance</span><span>{host}</span></div>
            <div><span>Handle</span><span>@{handle}</span></div>
            {channel?.ownerName && (
              <div><span>Owner</span><span>@{channel.ownerName}</span></div>
            )}
            {channel?.followersCount !== null && channel?.followersCount !== undefined && (
              <div><span>Followers</span><span>{channel.followersCount.toLocaleString()}</span></div>
            )}
            {channel?.videosCount !== null && channel?.videosCount !== undefined && (
              <div><span>Videos</span><span>{channel.videosCount.toLocaleString()}</span></div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
