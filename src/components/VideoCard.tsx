import { useEffect, useRef, useState } from 'react';
import { hasCaptions } from '../api/captions';
import {
  formatDuration,
  formatInstancesLabel,
  formatViews,
  type VideoItem,
} from '../api/voyageClient';

const liveStateCache = new Map<string, number | null>();

interface VideoCardProps {
  video: VideoItem;
  onSelect: (video: VideoItem) => void;
}

const dateFmt = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export function VideoCard({ video, onSelect }: VideoCardProps) {
  const cardRef = useRef<HTMLElement>(null);
  const [imgError, setImgError] = useState(false);
  const [ccAvailable, setCcAvailable] = useState(false);
  const [liveState, setLiveState] = useState<number | null>(() => {
    if (!video.isLive) return null;
    const key = `${video.instance}:${video.id}`;
    return liveStateCache.get(key) ?? null;
  });
  const published = dateFmt.format(new Date(video.publishedAt));
  const instanceLabel = formatInstancesLabel(video);

  useEffect(() => {
    if (!video.isLive) {
      setLiveState(null);
      return;
    }
    const key = `${video.instance}:${video.id}`;
    if (liveStateCache.has(key)) {
      setLiveState(liveStateCache.get(key) ?? null);
      return;
    }

    const controller = new AbortController();
    fetch(
      `https://${encodeURIComponent(video.instance)}/api/v1/videos/${encodeURIComponent(video.id)}`,
      { signal: controller.signal },
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { state?: { id?: number } } | null) => {
        const id = typeof data?.state?.id === 'number' ? data.state.id : null;
        liveStateCache.set(key, id);
        if (!controller.signal.aborted) {
          setLiveState(id);
        }
      })
      .catch(() => {
        // Keep duration fallback on network/CORS failure
      });

    return () => controller.abort();
  }, [video.isLive, video.instance, video.id]);

  useEffect(() => {
    setCcAvailable(false);
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    let cancelled = false;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      hasCaptions(video.instance, video.id).then((ok) => {
        if (!cancelled) setCcAvailable(ok);
      });
    });

    observer.observe(el);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [video.instance, video.id]);

  let badgeText = formatDuration(video.durationSeconds);
  let isOnAir = false;
  if (video.isLive) {
    if (liveState === 1) {
      badgeText = '● LIVE';
      isOnAir = true;
    } else if (liveState === 4) {
      badgeText = 'Upcoming';
    } else if (liveState === 5) {
      badgeText = 'Ended';
    }
  }

  return (
    <article ref={cardRef} className="video-card" onClick={() => onSelect(video)}>
      <div className="thumb-wrap">
        {!imgError && video.thumbnailUrl ? (
          <img
            src={video.thumbnailUrl}
            alt={video.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="thumb-fallback" aria-hidden="true">
            No preview
          </div>
        )}
        <span className={`duration-badge${isOnAir ? ' live' : ''}`}>{badgeText}</span>
      </div>
      <h3 className="video-title">{video.title}</h3>
      <div className="video-meta">
        <span>{video.channel}</span>
        <span>
          {formatViews(video.views)} · {published}
        </span>
        <span className="video-instance-row">
          <span className="instance-tag" title={instanceLabel.title}>
            {instanceLabel.text}
          </span>
          {ccAvailable && (
            <span className="cc-badge" title="Captions available">
              CC
            </span>
          )}
          {typeof video.relevanceScore === 'number' && (
            <span
              className="relevance-badge"
              title="Query match relevance score"
            >
              {video.relevanceScore}% match
            </span>
          )}
        </span>
      </div>
    </article>
  );
}
