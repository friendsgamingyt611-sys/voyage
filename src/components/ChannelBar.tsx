import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ChannelRef } from '../api/channels';
import { getEmbedUrl, type VideoItem } from '../api/voyageClient';
import { useChannel } from '../hooks/useChannel';

interface ChannelBarProps {
  video: VideoItem;
  currentTimeSeconds?: number;
  onOpenChannel?: (channel: ChannelRef) => void;
}

const MUTED_PALETTE = [
  '#3b4d6b',
  '#52446b',
  '#3b5e54',
  '#6b4c3b',
  '#4e5866',
  '#634454',
];

function hashHandle(handle: string): number {
  let h = 0;
  for (let i = 0; i < handle.length; i++) {
    h = (h * 31 + handle.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function formatCompact(n: number): string {
  return new Intl.NumberFormat(undefined, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(n);
}

export function ChannelBar({
  video,
  currentTimeSeconds = 0,
  onOpenChannel,
}: ChannelBarProps) {
  const { avatarUrl, followersCount, status } = useChannel(
    video.instance,
    video.channelHandle,
  );

  const [shareOpen, setShareOpen] = useState(false);
  const [includeTime, setIncludeTime] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'link' | 'embed' | null>(null);
  const [avatarError, setAvatarError] = useState(false);

  useEffect(() => {
    setAvatarError(false);
  }, [video.id, avatarUrl]);

  const shareBtnRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();

  const fallbackColor = useMemo(
    () => MUTED_PALETTE[hashHandle(video.channelHandle) % MUTED_PALETTE.length],
    [video.channelHandle],
  );

  const initials = useMemo(() => getInitials(video.channel), [video.channel]);

  useEffect(() => {
    if (!shareOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShareOpen(false);
        shareBtnRef.current?.focus();
      }
    };

    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        shareBtnRef.current?.contains(target)
      ) {
        return;
      }
      setShareOpen(false);
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [shareOpen]);

  const shareUrl = useMemo(() => {
    if (!includeTime || currentTimeSeconds <= 0) return video.videoUrl;
    const sep = video.videoUrl.includes('?') ? '&' : '?';
    return `${video.videoUrl}${sep}start=${Math.floor(currentTimeSeconds)}`;
  }, [video.videoUrl, includeTime, currentTimeSeconds]);

  const embedCode = useMemo(
    () =>
      `<iframe width="560" height="315" src="${getEmbedUrl(video)}" title="${video.title.replace(/"/g, '&quot;')}" frameborder="0" allowfullscreen sandbox="allow-same-origin allow-scripts allow-popups"></iframe>`,
    [video],
  );

  const copyText = (text: string, key: 'link' | 'embed') => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1500);
    });
  };

  const canWebShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const openChannel = onOpenChannel
    ? () =>
        onOpenChannel({
          host: video.instance,
          handle: video.channelHandle,
          displayName: video.channel,
        })
    : undefined;

  return (
    <div className="channel-bar">
      <div className="channel-left">
        <div
          className="channel-avatar"
          aria-hidden={!openChannel}
          role={openChannel ? 'button' : undefined}
          tabIndex={openChannel ? 0 : undefined}
          style={openChannel ? { cursor: 'pointer' } : undefined}
          onClick={openChannel}
          onKeyDown={
            openChannel
              ? (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openChannel();
                  }
                }
              : undefined
          }
        >
          {status === 'loading' ? (
            <span className="avatar-skeleton" />
          ) : avatarUrl && !avatarError ? (
            <img
              src={avatarUrl}
              alt={video.channel}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setAvatarError(true)}
            />
          ) : (
            <span
              className="avatar-initials"
              style={{ backgroundColor: fallbackColor }}
            >
              {initials}
            </span>
          )}
        </div>

        <div className="channel-text">
          <div
            className="channel-name"
            title={video.channel}
            role={openChannel ? 'button' : undefined}
            tabIndex={openChannel ? 0 : undefined}
            style={openChannel ? { cursor: 'pointer' } : undefined}
            onClick={openChannel}
            onKeyDown={
              openChannel
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openChannel();
                    }
                  }
                : undefined
            }
          >
            {video.channel}
          </div>
          <div className="channel-sub">
            {status === 'loading' ? (
              <span className="sub-placeholder" aria-hidden="true" />
            ) : followersCount !== null ? (
              `${formatCompact(followersCount)} followers`
            ) : (
              video.instance
            )}
          </div>
        </div>

        {/* Reserved slot for future Follow button */}
        <div className="channel-follow-slot" aria-hidden="true" />
      </div>

      <div className="channel-actions">
        <a
          className="like-pill"
          href={video.videoUrl}
          target="_blank"
          rel="noopener noreferrer"
          title={
            video.likes !== null
              ? `${video.likes.toLocaleString()} likes — open on ${video.instance}`
              : `Open on ${video.instance}`
          }
          aria-label={
            video.likes !== null
              ? `${video.likes.toLocaleString()} likes — like at ${video.instance}`
              : `Like at ${video.instance}`
          }
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 11v9H4v-9zM7 11l4-7c1.5 0 2.5 1 2 3l-.5 3H19a1.5 1.5 0 0 1 1.5 1.8l-1.3 6A2 2 0 0 1 17.3 20H7" />
          </svg>
          <span>{video.likes !== null ? formatCompact(video.likes) : '—'}</span>
          <span className="like-pill-host">· Like at {video.instance}</span>
        </a>

        <div className="share-wrap">
          <button
            ref={shareBtnRef}
            type="button"
            className="share-btn"
            aria-expanded={shareOpen}
            aria-haspopup="dialog"
            aria-controls={popoverId}
            onClick={() => setShareOpen((o) => !o)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13" />
            </svg>
            <span>Share</span>
          </button>

          {shareOpen && (
            <div
              ref={popoverRef}
              id={popoverId}
              className="share-popover"
              role="dialog"
              aria-label="Share video"
            >
              <label className="share-check">
                <input
                  type="checkbox"
                  checked={includeTime}
                  onChange={(e) => setIncludeTime(e.target.checked)}
                />
                <span>Start at current time</span>
              </label>

              <button
                type="button"
                className="share-action"
                onClick={() => copyText(shareUrl, 'link')}
              >
                {copiedKey === 'link' ? 'Copied' : 'Copy link'}
              </button>

              <button
                type="button"
                className="share-action"
                onClick={() => copyText(embedCode, 'embed')}
              >
                {copiedKey === 'embed' ? 'Copied' : 'Copy embed code'}
              </button>

              {canWebShare && (
                <button
                  type="button"
                  className="share-action"
                  onClick={() => {
                    void navigator.share({ title: video.title, url: shareUrl });
                    setShareOpen(false);
                  }}
                >
                  Share via device
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
