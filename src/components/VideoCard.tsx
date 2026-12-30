import { useState } from 'react';
import {
  formatDuration,
  formatInstancesLabel,
  formatViews,
  type VideoItem,
} from '../api/voyageClient';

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
  const [imgError, setImgError] = useState(false);
  const published = dateFmt.format(new Date(video.publishedAt));
  const instanceLabel = formatInstancesLabel(video);

  return (
    <article className="video-card" onClick={() => onSelect(video)}>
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
        <span className="duration-badge">{formatDuration(video.durationSeconds)}</span>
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
