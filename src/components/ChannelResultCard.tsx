import { useState } from 'react';
import {
  formatCompactCount,
  type ChannelSummary,
} from '../api/channels';

interface ChannelResultCardProps {
  channel: ChannelSummary;
  onOpenChannel: (channel: ChannelSummary) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

export function ChannelResultCard({ channel, onOpenChannel }: ChannelResultCardProps) {
  const [imgError, setImgError] = useState(false);

  const metaParts = [`@${channel.handle}@${channel.host}`];
  if (channel.followersCount !== null) {
    metaParts.push(`${formatCompactCount(channel.followersCount)} followers`);
  }
  if (channel.videosCount !== null) {
    metaParts.push(`${channel.videosCount.toLocaleString()} videos`);
  }

  return (
    <section
      className="channel-result-card"
      onClick={() => onOpenChannel(channel)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenChannel(channel);
        }
      }}
      aria-label={`Open channel ${channel.displayName}`}
    >
      <div className="channel-result-avatar" aria-hidden="true">
        {channel.avatarUrl && !imgError ? (
          <img
            src={channel.avatarUrl}
            alt={channel.displayName}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
          />
        ) : (
          <span className="channel-avatar-fallback">{getInitials(channel.displayName)}</span>
        )}
      </div>

      <div className="channel-result-info">
        <h2 className="channel-result-name">{channel.displayName}</h2>
        <p className="channel-result-meta">{metaParts.join(' · ')}</p>
        {channel.description && (
          <p className="channel-result-desc">{channel.description}</p>
        )}
      </div>

      <div
        className="channel-follow-col"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <a
          className="channel-follow-btn"
          href={channel.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Follow
        </a>
        <span className="channel-at-host">
          at{' '}
          <a
            href={channel.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {channel.host}
          </a>
        </span>
      </div>
    </section>
  );
}
