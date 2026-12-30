import { useEffect, useRef, useState } from 'react';

interface PeerTubeComment {
  id: number;
  text: string;
  createdAt: string;
  totalReplies: number;
  isDeleted?: boolean;
  account?: {
    name?: string;
    displayName?: string;
    host?: string;
    avatars?: { path: string; width?: number }[];
    avatar?: { path: string; width?: number } | null;
  };
}

interface CommentsSectionProps {
  instance: string;
  videoId: string;
  commentCount: number | null;
  videoUrl: string;
  onTotalChange?: (total: number) => void;
}

function commentSignature(c: PeerTubeComment): string {
  return `${c.id}|${c.createdAt}|${c.isDeleted ? 1 : 0}|${c.totalReplies}|${c.text}`;
}

/**
 * Computes whether a newly fetched comment-thread list differs from the currently
 * displayed list. If identical, returns `changed: false` so UI state and expanded
 * replies stay untouched without reloading.
 */
function diffCommentThreads(
  prev: PeerTubeComment[],
  next: PeerTubeComment[],
): { changed: boolean; merged: PeerTubeComment[]; staleReplyIds: number[] } {
  const prevBySigKey = new Map(prev.map((t) => [t.id, t]));
  const staleReplyIds: number[] = [];

  if (
    prev.length === next.length &&
    prev.every((t, i) => commentSignature(t) === commentSignature(next[i]))
  ) {
    return { changed: false, merged: prev, staleReplyIds };
  }

  const merged = next.map((incoming) => {
    const existing = prevBySigKey.get(incoming.id);
    if (existing && commentSignature(existing) === commentSignature(incoming)) {
      return existing; // Preserve object identity for unchanged threads
    }
    if (existing && existing.totalReplies !== incoming.totalReplies) {
      staleReplyIds.push(incoming.id);
    }
    return incoming;
  });

  return { changed: true, merged, staleReplyIds };
}

function stripHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return doc.body.textContent ?? '';
}

function getAvatarUrl(
  instance: string,
  account?: PeerTubeComment['account'],
): string | null {
  if (!account) return null;
  const list = account.avatars?.length
    ? account.avatars
    : account.avatar
      ? [account.avatar]
      : [];
  if (list.length === 0) return null;
  const sorted = [...list].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  const chosen = sorted.find((a) => (a.width ?? 0) >= 64) ?? sorted[sorted.length - 1];
  if (!chosen?.path) return null;
  return chosen.path.startsWith('http')
    ? chosen.path
    : `https://${instance}${chosen.path}`;
}

const dateFmt = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function CommentRow({
  comment,
  instance,
  isReply = false,
}: {
  comment: PeerTubeComment;
  instance: string;
  isReply?: boolean;
}) {
  const [imgErr, setImgErr] = useState(false);
  const name =
    comment.account?.displayName || comment.account?.name || 'Anonymous';
  const avatarUrl = getAvatarUrl(instance, comment.account);
  const initials = name.slice(0, 2).toUpperCase();

  return (
    <div className={`comment-row ${isReply ? 'is-reply' : ''}`}>
      <div className="comment-avatar" aria-hidden="true">
        {avatarUrl && !imgErr ? (
          <img
            src={avatarUrl}
            alt={name}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgErr(true)}
          />
        ) : (
          <span className="comment-initials">{initials}</span>
        )}
      </div>
      <div className="comment-body">
        <div className="comment-meta">
          <span className="comment-author">{name}</span>
          <span className="comment-date">
            {dateFmt.format(new Date(comment.createdAt))}
          </span>
        </div>
        <div className="comment-text">
          {comment.isDeleted ? '[deleted]' : stripHtml(comment.text)}
        </div>
      </div>
    </div>
  );
}

export function CommentsSection({
  instance,
  videoId,
  commentCount,
  videoUrl,
  onTotalChange,
}: CommentsSectionProps) {
  const [sort, setSort] = useState<'-createdAt' | 'createdAt'>('-createdAt');
  const [threads, setThreads] = useState<PeerTubeComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [repliesByThread, setRepliesByThread] = useState<
    Record<number, PeerTubeComment[]>
  >({});
  const [openReplies, setOpenReplies] = useState<Record<number, boolean>>({});
  const [loadingReplies, setLoadingReplies] = useState<Record<number, boolean>>({});

  // Track the loaded video+sort key so switching ONLY `instance` diffs in-place
  // instead of clearing and reloading identical comments.
  const loadedContextRef = useRef<string>('');
  const threadsRef = useRef<PeerTubeComment[]>([]);
  threadsRef.current = threads;

  useEffect(() => {
    const contextKey = `${videoId}|${sort}`;
    const isMirrorSwitch = loadedContextRef.current === contextKey;
    loadedContextRef.current = contextKey;

    const controller = new AbortController();
    setSyncNotice(null);

    if (!isMirrorSwitch) {
      setLoading(true);
      setError(null);
      setThreads([]);
      setRepliesByThread({});
      setOpenReplies({});
    }

    const timer = setTimeout(() => controller.abort(), 5000);

    fetch(
      `https://${instance}/api/v1/videos/${encodeURIComponent(videoId)}/comment-threads?sort=${sort}&count=25`,
      { signal: controller.signal },
    )
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<{ total?: number; data?: PeerTubeComment[] }>;
      })
      .then((json) => {
        if (typeof json.total === 'number') {
          onTotalChange?.(json.total);
        }
        const clean = (json.data ?? []).filter(
          (t) => !t.isDeleted || t.totalReplies > 0,
        );

        if (isMirrorSwitch) {
          const { changed, merged, staleReplyIds } = diffCommentThreads(
            threadsRef.current,
            clean,
          );
          if (changed) {
            setThreads(merged);
            if (staleReplyIds.length > 0) {
              setRepliesByThread((prev) => {
                const next = { ...prev };
                for (const id of staleReplyIds) {
                  delete next[id];
                }
                return next;
              });
            }
            setSyncNotice(`Comments updated from ${instance}`);
          }
          setError(null);
        } else {
          setThreads(clean);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (isMirrorSwitch) {
          setSyncNotice(`Could not check comments on ${instance} — keeping loaded comments.`);
        } else {
          setError('Comments unavailable from this instance.');
        }
      })
      .finally(() => {
        clearTimeout(timer);
        if (!isMirrorSwitch) {
          setLoading(false);
        }
      });

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [instance, videoId, sort]);

  const toggleReplies = async (threadId: number) => {
    const nextOpen = !openReplies[threadId];
    setOpenReplies((prev) => ({ ...prev, [threadId]: nextOpen }));

    if (nextOpen && !repliesByThread[threadId]) {
      setLoadingReplies((prev) => ({ ...prev, [threadId]: true }));
      try {
        const res = await fetch(
          `https://${instance}/api/v1/videos/${encodeURIComponent(videoId)}/comment-threads/${threadId}`,
        );
        if (res.ok) {
          const json = (await res.json()) as {
            children?: { comment: PeerTubeComment }[];
          };
          const list = (json.children ?? [])
            .map((c) => c.comment)
            .filter((c) => Boolean(c) && !c.isDeleted);
          setRepliesByThread((prev) => ({ ...prev, [threadId]: list }));
        }
      } catch {
        // Ignore reply fetch errors
      } finally {
        setLoadingReplies((prev) => ({ ...prev, [threadId]: false }));
      }
    }
  };

  return (
    <section className="comments-section" aria-label="Comments">
      <div className="comments-header">
        <div className="comments-header-left">
          <h2>{commentCount !== null ? `${commentCount.toLocaleString()} Comments` : 'Comments'}</h2>
          <select
            className="comments-sort"
            aria-label="Sort comments"
            value={sort}
            onChange={(e) =>
              setSort(e.target.value as '-createdAt' | 'createdAt')
            }
          >
            <option value="-createdAt">Newest first</option>
            <option value="createdAt">Oldest first</option>
          </select>
        </div>

        <a
          href={videoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="comments-origin-link"
        >
          Comment on {instance} ↗
        </a>
      </div>

      {syncNotice && <div className="comments-status">{syncNotice}</div>}

      {loading ? (
        <div className="comments-status">Loading comments...</div>
      ) : error ? (
        <div className="comments-status">{error}</div>
      ) : threads.length === 0 ? (
        <div className="comments-status">No comments yet.</div>
      ) : (
        <div className="comments-list">
          {threads.map((thread) => (
            <div key={thread.id} className="comment-thread">
              <CommentRow comment={thread} instance={instance} />

              {thread.totalReplies > 0 && (
                <div className="comment-replies-wrap">
                  <button
                    type="button"
                    className="replies-toggle"
                    onClick={() => void toggleReplies(thread.id)}
                  >
                    {openReplies[thread.id] ? '▴' : '▾'}{' '}
                    {thread.totalReplies}{' '}
                    {thread.totalReplies === 1 ? 'reply' : 'replies'}
                  </button>

                  {openReplies[thread.id] && (
                    <div className="comment-replies">
                      {loadingReplies[thread.id] ? (
                        <div className="comments-status">Loading replies...</div>
                      ) : (
                        (repliesByThread[thread.id] ?? []).map((reply) => (
                          <CommentRow
                            key={reply.id}
                            comment={reply}
                            instance={instance}
                            isReply
                          />
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
