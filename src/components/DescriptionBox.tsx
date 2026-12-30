import { useId, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { parseDescription } from '../utils/descriptionParser';

interface MirrorSource {
  host: string;
  url: string;
}

interface DescriptionBoxProps {
  views?: number;
  likes?: number;
  date?: string;
  description?: string;
  url?: string;
  host?: string;
  instances?: string[];
  activeInstance?: string;
  onSelectInstance?: (host: string) => void;
  videoId?: string;
  shortUUID?: string;
  onSeek?: (seconds: number) => void;
  onTag?: (tag: string) => void;
}

const MIRROR_STEP = 3;

const MARKDOWN_COMPONENTS = {
  a: ({ href, children }: { href?: string; children?: React.ReactNode }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
};

export function DescriptionBox({
  views,
  likes,
  date,
  description,
  url,
  host,
  instances,
  activeInstance,
  onSelectInstance,
  videoId,
  shortUUID,
  onSeek,
  onTag,
}: DescriptionBoxProps) {
  const [open, setOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [visibleMirrors, setVisibleMirrors] = useState(MIRROR_STEP);
  const cardRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const lessRef = useRef<HTMLButtonElement>(null);
  const revealId = useId();

  const mirrorSources = useMemo<MirrorSource[]>(() => {
    const hosts = Array.from(
      new Set([...(instances ?? []), ...(host ? [host] : [])].filter(Boolean)),
    );
    return hosts.map((h) => {
      if (h === host && url) {
        return { host: h, url };
      }
      const ref = shortUUID
        ? `https://${h}/w/${shortUUID}`
        : videoId
          ? `https://${h}/videos/watch/${videoId}`
          : url || `https://${h}`;
      return { host: h, url: ref };
    });
  }, [instances, host, url, shortUUID, videoId]);

  const hasMultipleMirrors = mirrorSources.length >= 2;
  const shownMirrors = mirrorSources.slice(0, visibleMirrors);
  const remainingMirrors = Math.max(0, mirrorSources.length - visibleMirrors);

  const parsed = useMemo(() => parseDescription(description), [description]);

  const fullDate = useMemo(() => {
    if (!date) return '';
    return new Intl.DateTimeFormat(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(date));
  }, [date]);

  const compactViews = useMemo(() => {
    if (views == null) return '';
    return `${new Intl.NumberFormat(undefined, {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(views)} views`;
  }, [views]);

  const detailRows = useMemo(() => {
    const fmtNum = (n?: number) => (n == null ? '' : Number(n).toLocaleString());
    return [
      { key: 'date', label: 'Date', value: fullDate },
      { key: 'views', label: 'Views', value: fmtNum(views) },
      { key: 'likes', label: 'Likes', value: fmtNum(likes) },
    ].filter((r) => Boolean(r.value));
  }, [fullDate, views, likes]);

  const setExpanded = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      requestAnimationFrame(() => lessRef.current?.focus({ preventScroll: true }));
    } else {
      requestAnimationFrame(() => {
        toggleRef.current?.focus({ preventScroll: true });
        if (cardRef.current && cardRef.current.getBoundingClientRect().top < 72) {
          cardRef.current.scrollIntoView({ block: 'start', behavior: 'smooth' });
        }
      });
    }
  };

  const handleCopy = (targetUrl: string | undefined, key: string) => {
    if (!targetUrl) return;
    navigator.clipboard?.writeText(targetUrl).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1500);
    });
  };

  return (
    <section
      ref={cardRef}
      className={`desc ${open ? 'open' : ''}`}
      aria-label="Video description"
      onClick={(e) => {
        if (open) return;
        const target = e.target as HTMLElement;
        if (target.closest('a, button')) return;
        setExpanded(true);
      }}
    >
      <div className="meta">
        {compactViews}
        {fullDate && <span>{fullDate}</span>}
      </div>

      {parsed.tags.length > 0 && (
        <div className="reveal">
          <div inert={!open}>
            <div className="tags">
              {parsed.tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => onTag?.(tag)}
                >
                  #{tag}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {parsed.body && (
        <div className="body">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={MARKDOWN_COMPONENTS}
          >
            {parsed.body}
          </ReactMarkdown>
        </div>
      )}

      <button
        ref={toggleRef}
        type="button"
        className="toggle"
        aria-expanded={open}
        aria-controls={revealId}
        onClick={() => setExpanded(true)}
      >
        Show more
      </button>

      <div className="reveal" id={revealId}>
        <div inert={!open}>
          {parsed.chapters.length > 0 && (
            <>
              <h3>Chapters</h3>
              <ul className="chapters">
                {parsed.chapters.map((ch) => (
                  <li key={`${ch.t}-${ch.label}`}>
                    <button type="button" onClick={() => onSeek?.(ch.t)}>
                      <time>{ch.stamp}</time>
                      <span>{ch.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {detailRows.length > 0 && (
            <>
              <h3>Video details</h3>
              <dl>
                {detailRows.map((row) => (
                  <div className="row" key={row.key}>
                    <dt>
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        {row.key === 'date' && (
                          <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />
                        )}
                        {row.key === 'views' && (
                          <>
                            <path d="M4 5h16v14H4z" />
                            <path d="M10 9l5 3-5 3z" />
                          </>
                        )}
                        {row.key === 'likes' && (
                          <path d="M7 11v9H4v-9zM7 11l4-7c1.5 0 2.5 1 2 3l-.5 3H19a1.5 1.5 0 0 1 1.5 1.8l-1.3 6A2 2 0 0 1 17.3 20H7" />
                        )}
                      </svg>
                      {row.label}
                    </dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}

          {hasMultipleMirrors && (
            <>
              <h3>Available on ({mirrorSources.length} instances)</h3>
              <ul className="mirror-list">
                {shownMirrors.map((m) => {
                  const isActive = m.host === (activeInstance ?? host);
                  return (
                    <li className={`mirror-row ${isActive ? 'active' : ''}`} key={m.host}>
                      <a
                        className="mirror-link"
                        href={m.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={m.url}
                      >
                        Open on {m.host} ↗
                      </a>
                      <div className="mirror-actions">
                        {onSelectInstance && (
                          <button
                            type="button"
                            className={`mirror-use ${isActive ? 'active' : ''}`}
                            disabled={isActive}
                            onClick={() => onSelectInstance(m.host)}
                          >
                            {isActive ? 'Active' : 'Watch here'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="mirror-copy"
                          onClick={() => handleCopy(m.url, m.host)}
                        >
                          {copiedKey === m.host ? 'Copied' : 'Copy link'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {mirrorSources.length > MIRROR_STEP && (
                <button
                  type="button"
                  className="mirror-more"
                  onClick={() =>
                    remainingMirrors > 0
                      ? setVisibleMirrors((n) => Math.min(mirrorSources.length, n + MIRROR_STEP))
                      : setVisibleMirrors(MIRROR_STEP)
                  }
                >
                  {remainingMirrors > 0
                    ? `Show more (${Math.min(MIRROR_STEP, remainingMirrors)} of ${remainingMirrors} remaining)`
                    : 'Show less'}
                </button>
              )}
            </>
          )}

          <hr />
          <div className="foot">
            {!hasMultipleMirrors && url && (
              <>
                <a href={url} target="_blank" rel="noopener noreferrer">
                  Open on {host || 'source'} ↗
                </a>
                <button type="button" onClick={() => handleCopy(url, 'primary')}>
                  {copiedKey === 'primary' ? 'Copied' : 'Copy link'}
                </button>
              </>
            )}
            <button
              ref={lessRef}
              type="button"
              className="push"
              aria-expanded={open}
              aria-controls={revealId}
              onClick={() => setExpanded(false)}
            >
              Show less
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
