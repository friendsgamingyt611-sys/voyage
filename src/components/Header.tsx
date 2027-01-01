import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { VideoItem } from '../api/voyageClient';
import { showJoyage } from '../joyage';
import { describeActiveBackend, type VoyageSettings } from '../settings';

interface HeaderProps {
  query: string;
  sidebarOpen: boolean;
  showSidebarToggle?: boolean;
  videos?: VideoItem[];
  settings: VoyageSettings;
  onOpenSettings: () => void;
  onSearch: (q: string) => void;
  onGoHome: () => void;
  onRefresh: () => void;
  onToggleSidebar: () => void;
}

interface Suggestion {
  value: string;
  source: 'Recent' | 'Tag' | 'Channel';
}

const RECENT_SEARCHES_KEY = 'voyage:v1:recent-searches';

function readRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(q: string): void {
  const clean = q.trim();
  if (!clean) return;
  try {
    const next = [clean, ...readRecentSearches().filter((x) => x !== clean)].slice(0, 10);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

function removeRecentSearch(q: string): string[] {
  const next = readRecentSearches().filter((x) => x !== q);
  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function Header({
  query,
  sidebarOpen,
  showSidebarToggle = true,
  videos = [],
  settings,
  onOpenSettings,
  onSearch,
  onGoHome,
  onRefresh,
  onToggleSidebar,
}: HeaderProps) {
  const backendMeta = useMemo(
    () => describeActiveBackend(settings, query.trim().length > 0),
    [settings, query],
  );
  const [draft, setDraft] = useState(query);
  const [scrolled, setScrolled] = useState(false);
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [recentList, setRecentList] = useState<string[]>(() => readRecentSearches());
  const [refreshSpin, setRefreshSpin] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const el = logoRef.current;
    if (!el || !settings.joyageEnabled) return;

    const controller = new AbortController();
    let cleanup: (() => void) | null = null;
    showJoyage(el, controller.signal)
      .then((fn) => {
        if (controller.signal.aborted) {
          fn?.();
        } else {
          cleanup = fn;
        }
      })
      .catch(() => {
        // Keep default logo on error
      });

    return () => {
      controller.abort();
      cleanup?.();
    };
  }, [settings.joyageEnabled]);

  useEffect(() => {
    setDraft(query);
  }, [query]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) {
        setFocused(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const suggestions = useMemo<Suggestion[]>(() => {
    const needle = draft.trim().toLowerCase();
    const out: Suggestion[] = [];
    const seen = new Set<string>();

    for (const r of recentList) {
      if (!needle || r.toLowerCase().includes(needle)) {
        const key = r.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          out.push({ value: r, source: 'Recent' });
        }
      }
    }

    if (needle) {
      for (const v of videos) {
        for (const tag of v.tags ?? []) {
          const key = tag.toLowerCase();
          if (key.includes(needle) && !seen.has(key)) {
            seen.add(key);
            out.push({ value: tag, source: 'Tag' });
          }
        }
        if (v.channel) {
          const key = v.channel.toLowerCase();
          if (key.includes(needle) && !seen.has(key)) {
            seen.add(key);
            out.push({ value: v.channel, source: 'Channel' });
          }
        }
      }
    }

    return out.slice(0, 8);
  }, [draft, recentList, videos]);

  const submitQuery = (q: string) => {
    const clean = q.trim();
    if (clean) {
      saveRecentSearch(clean);
      setRecentList(readRecentSearches());
    }
    setDraft(clean);
    setFocused(false);
    setActiveIndex(-1);
    onSearch(clean);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (activeIndex >= 0 && suggestions[activeIndex]) {
      submitQuery(suggestions[activeIndex].value);
    } else {
      submitQuery(draft);
    }
  };

  return (
    <header className={`top-header ${scrolled ? 'scrolled' : ''}`}>
      <div className="header-left">
        {showSidebarToggle && (
          <button
            type="button"
            className="sidebar-toggle-btn"
            onClick={onToggleSidebar}
            aria-expanded={sidebarOpen}
            aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M3.5 5h17" />
              <path d="M3.5 12h17" />
              <path d="M3.5 19h17" />
            </svg>
          </button>
        )}
        <button ref={logoRef} type="button" className="brand-btn" onClick={onGoHome} aria-label="Voyage home">
          <svg
            className="brand-mark"
            width="30"
            height="30"
            viewBox="0 0 48 48"
            fill="none"
            strokeWidth="5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M11 9L39 24" stroke="var(--logo-blue)" />
            <path d="M39 24L11 39" stroke="var(--logo-orange)" />
            <path d="M11 39V9" stroke="var(--logo-edge)" />
            <circle cx="11" cy="9" r="7" fill="var(--logo-blue)" />
            <circle cx="11" cy="39" r="7" fill="var(--logo-neutral)" />
            <circle cx="39" cy="24" r="7" fill="var(--logo-orange)" />
          </svg>
          <span className="brand-wordmark">Voyage</span>
        </button>
      </div>

      <div className="search-wrap" ref={wrapRef}>
        <form className="search-form" onSubmit={handleSubmit}>
          <button
            type="button"
            className="refresh-btn"
            onClick={() => {
              setRefreshSpin((n) => n + 1);
              onRefresh();
            }}
            aria-label="Refresh feed"
            title="Refresh feed"
          >
            <svg
              key={refreshSpin}
              className={refreshSpin > 0 ? 'is-spinning' : undefined}
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.8"
              strokeLinecap="butt"
              strokeLinejoin="miter"
              aria-hidden="true"
            >
              <path d="M5.5 10.5A7 7 0 0 1 17.6 7.4" />
              <path d="M18.2 4.6l-.5 3.4-3.4-.5" />
              <path d="M18.5 13.5A7 7 0 0 1 6.4 16.6" />
              <path d="M5.8 19.4l.5-3.4 3.4.5" />
            </svg>
          </button>
          <div className="search-pill">
            <input
              type="search"
              className="search-input"
              placeholder="Search PeerTube"
              value={draft}
              onFocus={() => setFocused(true)}
              onChange={(e) => {
                const next = e.target.value;
                setDraft(next);
                setFocused(true);
                setActiveIndex(-1);
                if (next === '' && query !== '') {
                  onSearch('');
                }
              }}
              onKeyDown={(e) => {
                if (!focused || suggestions.length === 0) return;
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActiveIndex((i) => Math.min(i + 1, suggestions.length - 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActiveIndex((i) => Math.max(i - 1, -1));
                } else if (e.key === 'Escape') {
                  setFocused(false);
                  setActiveIndex(-1);
                }
              }}
              aria-autocomplete="list"
              aria-expanded={focused && suggestions.length > 0}
            />
            <button
              type="submit"
              className="search-btn"
              aria-label="Search"
              title="Search"
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </button>
          </div>
        </form>

        {focused && suggestions.length > 0 && (
          <ul className="search-suggestions" role="listbox" aria-label="Search suggestions">
            {suggestions.map((s, idx) => (
              <li
                key={`${s.source}-${s.value}`}
                role="option"
                aria-selected={idx === activeIndex}
                className={`suggestion-item ${idx === activeIndex ? 'active' : ''}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  submitQuery(s.value);
                }}
              >
                <span className="suggestion-text">{s.value}</span>
                <span className="suggestion-meta">
                  <span className="suggestion-source">{s.source}</span>
                  {s.source === 'Recent' && (
                    <button
                      type="button"
                      className="suggestion-remove"
                      aria-label={`Remove ${s.value}`}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setRecentList(removeRecentSearch(s.value));
                      }}
                    >
                      ×
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="header-right">
        <button
          type="button"
          className="theme-btn"
          style={{ width: 'var(--icon-btn-size)', padding: 0, justifyContent: 'center' }}
          onClick={onOpenSettings}
          aria-label="Open settings"
          title="Settings"
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
        <span className="made-with" title={backendMeta.attribution}>
          {backendMeta.label === 'Sepia Search' ? (
            <>
              Powered by{' '}
              <a
                href="https://sepiasearch.org"
                target="_blank"
                rel="noopener noreferrer"
                className="sepia-brand"
              >
                <span className="sepia-word">Sepia</span>{' '}
                <span className="search-word">Search</span>
              </a>
            </>
          ) : (
            `Powered by ${backendMeta.label}`
          )}
        </span>
      </div>
    </header>
  );
}
