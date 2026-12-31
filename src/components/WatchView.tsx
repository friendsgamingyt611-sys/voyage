import { useEffect, useMemo, useState } from 'react';
import type { ChannelRef } from '../api/channels';
import {
  formatDuration,
  formatInstancesLabel,
  formatViews,
  type VideoItem,
} from '../api/voyageClient';
import { useVideoDetails } from '../hooks/useVideoDetails';
import type { VoyageSettings } from '../settings';
import { DescriptionBox } from './DescriptionBox';
import { ChannelBar } from './ChannelBar';
import { CommentsSection } from './CommentsSection';
import { VoyagePlayer, type SeekRequest } from './player/VoyagePlayer';

interface WatchViewProps {
  video: VideoItem;
  related: VideoItem[];
  settings: VoyageSettings;
  onSelectVideo: (video: VideoItem) => void;
  onOpenChannel?: (channel: ChannelRef) => void;
  onTagSearch: (tag: string) => void;
  onBack: () => void;
}

export function WatchView({
  video,
  related,
  settings,
  onSelectVideo,
  onOpenChannel,
  onTagSearch,
  onBack,
}: WatchViewProps) {
  const activeVideo = useVideoDetails(video, settings);
  const [selectedInstance, setSelectedInstance] = useState<string>(video.instance);
  const [seekRequest, setSeekRequest] = useState<SeekRequest | null>(null);
  const [currentTimeSeconds, setCurrentTimeSeconds] = useState<number>(0);
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});
  const [commentTotal, setCommentTotal] = useState<number | null>(video.comments);

  const availableInstances = useMemo(
    () =>
      Array.from(
        new Set([...(activeVideo.instances ?? []), activeVideo.instance].filter(Boolean)),
      ),
    [activeVideo.instances, activeVideo.instance],
  );

  useEffect(() => {
    setSelectedInstance(video.instance);
    setSeekRequest(null);
    setCurrentTimeSeconds(0);
    setCommentTotal(video.comments);
  }, [video.id, video.instance, video.comments]);

  useEffect(() => {
    if (commentTotal === null && activeVideo.comments !== null) {
      setCommentTotal(activeVideo.comments);
    }
  }, [activeVideo.comments, commentTotal]);

  const effectiveInstance = availableInstances.includes(selectedInstance)
    ? selectedInstance
    : activeVideo.instance;

  const effectiveVideoUrl = useMemo(() => {
    if (effectiveInstance === activeVideo.instance && activeVideo.videoUrl) {
      return activeVideo.videoUrl;
    }
    return activeVideo.shortUUID
      ? `https://${effectiveInstance}/w/${activeVideo.shortUUID}`
      : `https://${effectiveInstance}/videos/watch/${activeVideo.id}`;
  }, [effectiveInstance, activeVideo.instance, activeVideo.videoUrl, activeVideo.shortUUID, activeVideo.id]);

  const displayVideo = useMemo<VideoItem>(
    () => ({
      ...activeVideo,
      instance: effectiveInstance,
      videoUrl: effectiveVideoUrl,
    }),
    [activeVideo, effectiveInstance, effectiveVideoUrl],
  );

  const upNext = related.filter(
    (v) => v.id !== video.id || v.instance !== video.instance,
  );

  return (
    <div>
      <div style={{ marginBottom: 12 }}>
        <button type="button" className="back-btn" onClick={onBack}>
          ← Back to results
        </button>
      </div>

      <div className="watch-layout">
        <div>
          <VoyagePlayer
            video={displayVideo}
            instances={availableInstances}
            activeInstance={effectiveInstance}
            onSelectInstance={
              availableInstances.length >= 2 ? setSelectedInstance : undefined
            }
            seekRequest={seekRequest}
            onTimeUpdate={setCurrentTimeSeconds}
          />

          <h1 className="watch-title">{displayVideo.title}</h1>

          <ChannelBar
            video={displayVideo}
            currentTimeSeconds={currentTimeSeconds}
            onOpenChannel={onOpenChannel}
          />

          <DescriptionBox
            key={`${activeVideo.id}`}
            views={displayVideo.views}
            likes={displayVideo.likes ?? undefined}
            date={displayVideo.publishedAt}
            description={displayVideo.description}
            url={displayVideo.videoUrl}
            host={displayVideo.instance}
            instances={availableInstances}
            activeInstance={effectiveInstance}
            onSelectInstance={
              availableInstances.length >= 2 ? setSelectedInstance : undefined
            }
            videoId={displayVideo.id}
            shortUUID={displayVideo.shortUUID}
            onSeek={(seconds) =>
              setSeekRequest((prev) => ({ seconds, nonce: (prev?.nonce ?? 0) + 1 }))
            }
            onTag={onTagSearch}
          />

          <CommentsSection
            instance={displayVideo.instance}
            videoId={displayVideo.id}
            commentCount={commentTotal}
            videoUrl={displayVideo.videoUrl}
            onTotalChange={setCommentTotal}
          />
        </div>

        <aside>
          <h2 style={{ fontSize: '1rem', margin: '0 0 12px' }}>Up Next</h2>
          <div className="up-next-list">
            {upNext.map((item) => {
              const itemKey = `${item.instance}:${item.id}`;
              const instanceLabel = formatInstancesLabel(item);
              return (
                <div
                  key={itemKey}
                  className="up-next-item"
                  onClick={() => onSelectVideo(item)}
                >
                  <div className="thumb-wrap">
                    {!brokenThumbs[itemKey] && item.thumbnailUrl ? (
                      <img
                        src={item.thumbnailUrl}
                        alt={item.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenThumbs((prev) => ({ ...prev, [itemKey]: true }))
                        }
                      />
                    ) : (
                      <div className="thumb-fallback" aria-hidden="true">
                        No preview
                      </div>
                    )}
                    <span className="duration-badge">
                      {formatDuration(item.durationSeconds)}
                    </span>
                  </div>
                  <div>
                    <div className="video-title" style={{ fontSize: '0.85rem' }}>
                      {item.title}
                    </div>
                    <div className="video-meta" style={{ marginTop: 4 }}>
                      <span>{item.channel}</span>
                      <span>{formatViews(item.views)}</span>
                      <span className="instance-tag" title={instanceLabel.title}>
                        {instanceLabel.text}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
}
