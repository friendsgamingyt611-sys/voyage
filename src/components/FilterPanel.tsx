import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ProviderCapabilities, SortOption } from 'peertube-federated-search';
import {
  CATEGORIES,
  LANGUAGE_CODES,
  effectiveSort,
  languageName,
  type ClientSortOption,
  type FilterKey,
  type FilterState,
} from '../filters';

interface FilterPanelProps {
  state: FilterState;
  activeCount: number;
  chips: { key: FilterKey; label: string }[];
  loadedInstances: string[];
  capabilities: ProviderCapabilities;
  pageSort: ClientSortOption | '';
  onPageSortChange: (sort: ClientSortOption | '') => void;
  onUpdate: (patch: Partial<FilterState>, replace?: boolean) => void;
  onClear: (key: FilterKey) => void;
  onReset: () => void;
}

const RECENT_INSTANCES_KEY = 'voyage:v1:recent-instances';

function readRecentInstances(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_INSTANCES_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function saveRecentInstance(inst: string): void {
  if (!inst.trim()) return;
  try {
    const next = [inst.trim(), ...readRecentInstances().filter((i) => i !== inst.trim())].slice(0, 10);
    localStorage.setItem(RECENT_INSTANCES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

const SORT_OPTIONS: Array<{ value: SortOption; label: string }> = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'trending', label: 'Trending' },
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'views', label: 'Most viewed' },
  { value: 'likes', label: 'Most liked' },
];

const TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'Videos & channels' },
  { value: 'videos', label: 'Videos only' },
  { value: 'channels', label: 'Channels only' },
];

const PAGE_SORT_OPTIONS: Array<{ value: ClientSortOption | ''; label: string }> = [
  { value: '', label: 'Page sort: Default' },
  { value: 'trending', label: 'Page sort: Trending' },
  { value: 'newest', label: 'Page sort: Newest' },
  { value: 'oldest', label: 'Page sort: Oldest' },
  { value: 'views', label: 'Page sort: Most viewed' },
  { value: 'likes', label: 'Page sort: Most liked' },
];

export function FilterPanel({
  state,
  activeCount,
  chips,
  loadedInstances,
  capabilities,
  pageSort,
  onPageSortChange,
  onUpdate,
  onClear,
  onReset,
}: FilterPanelProps) {
  const [open, setOpen] = useState(false);
  const [instDraft, setInstDraft] = useState(String(state.inst));
  const btnRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const dialogId = useId();
  const datalistId = useId();

  useEffect(() => {
    setInstDraft(String(state.inst));
  }, [state.inst]);

  // Debounce instance text input (~300ms)
  useEffect(() => {
    if (instDraft === state.inst) return;
    const t = window.setTimeout(() => {
      const clean = instDraft.trim();
      if (clean) saveRecentInstance(clean);
      onUpdate({ inst: clean });
    }, 300);
    return () => window.clearTimeout(t);
  }, [instDraft, state.inst, onUpdate]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (dialogRef.current?.contains(target) || btnRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  const instanceSuggestions = useMemo(() => {
    const recent = readRecentInstances();
    return Array.from(new Set([...recent, ...loadedInstances])).sort();
  }, [loadedInstances]);

  const currentSort = effectiveSort(state);
  const isClientOnly = (k: FilterKey): boolean => {
    if (k === 'sub') return !capabilities.supportsCaptionsFilter;
    if (k === 'dur') return !capabilities.supportsDurationFilter;
    if (k === 'date') return !capabilities.supportsDateFilter;
    if (k === 'inst') return !capabilities.supportsInstanceFilter;
    return false;
  };

  return (
    <div className="filters-root">
      <div className="filters-bar">
        <button
          ref={btnRef}
          type="button"
          className={`filters-trigger ${activeCount > 0 ? 'has-active' : ''}`}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-controls={dialogId}
          onClick={() => setOpen((o) => !o)}
        >
          <span>Filters</span>
          {activeCount > 0 && <span className="filters-badge">{activeCount}</span>}
        </button>

        {chips.length > 0 && (
          <div className="chips-row" aria-label="Active filters">
            {chips.map((c) => (
              <button
                key={c.key}
                type="button"
                className="filter-chip"
                onClick={() => onClear(c.key)}
                title={`Remove ${c.label}`}
              >
                <span>{c.label}</span>
                <span aria-hidden="true">×</span>
              </button>
            ))}
            <button type="button" className="chips-clear" onClick={onReset}>
              Clear all
            </button>
          </div>
        )}

        <select
          className={`page-sort-select ${pageSort ? 'has-active' : ''}`}
          value={pageSort}
          onChange={(e) => onPageSortChange(e.target.value as ClientSortOption | '')}
          aria-label="Sort videos on current page"
          title="Sort only the videos currently loaded on this page"
        >
          {PAGE_SORT_OPTIONS.map((opt) => (
            <option key={opt.value || 'default'} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {open && (
        <div
          ref={dialogRef}
          id={dialogId}
          className="filter-popover"
          role="dialog"
          aria-label="Search filters"
        >
          <div className="filter-group">
            <span className="filter-label">Sort</span>
            <div className="sort-pills" role="radiogroup" aria-label="Sort order">
              {SORT_OPTIONS.map((opt) => {
                const disabled =
                  !capabilities.supportedSorts.includes(opt.value) ||
                  (opt.value === 'relevance' && !state.q);
                const selected = currentSort === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={disabled}
                    className={`sort-pill ${selected ? 'selected' : ''}`}
                    onClick={() => onUpdate({ sort: opt.value })}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {Boolean(state.q) && (
            <div className="filter-group">
              <span className="filter-label">Search type</span>
              <div className="sort-pills" role="radiogroup" aria-label="Search type">
                {TYPE_OPTIONS.map((opt) => {
                  const selected = (String(state.type) || 'all') === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`sort-pill ${selected ? 'selected' : ''}`}
                      onClick={() => onUpdate({ type: opt.value })}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="filter-grid">
            <label className="filter-field">
              <span className="filter-label">Category</span>
              <select
                value={String(state.cat)}
                onChange={(e) => onUpdate({ cat: e.target.value })}
              >
                <option value="">All categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="filter-field">
              <span className="filter-label">Language</span>
              <select
                value={String(state.lang)}
                onChange={(e) => onUpdate({ lang: e.target.value })}
              >
                <option value="">Any language</option>
                {LANGUAGE_CODES.map((code) => (
                  <option key={code} value={code}>
                    {languageName(code)}
                  </option>
                ))}
              </select>
            </label>

            <label className="filter-field">
              <span className="filter-label">
                Subtitles
                {isClientOnly('sub') && (
                  <small className="client-hint">Filters loaded results</small>
                )}
              </span>
              <select
                value={String(state.sub)}
                onChange={(e) => onUpdate({ sub: e.target.value })}
              >
                <option value="">Any subtitles</option>
                {LANGUAGE_CODES.map((code) => (
                  <option key={code} value={code}>
                    {languageName(code)}
                  </option>
                ))}
              </select>
            </label>

            <label className="filter-field">
              <span className="filter-label">
                Instance
                {isClientOnly('inst') && (
                  <small className="client-hint">Filters loaded results</small>
                )}
              </span>
              <input
                type="text"
                list={datalistId}
                placeholder="e.g. tilvids.com"
                value={instDraft}
                onChange={(e) => setInstDraft(e.target.value)}
              />
              <datalist id={datalistId}>
                {instanceSuggestions.map((inst) => (
                  <option key={inst} value={inst} />
                ))}
              </datalist>
            </label>

            <label className="filter-field">
              <span className="filter-label">
                Duration
                {isClientOnly('dur') && (
                  <small className="client-hint">Filters loaded results</small>
                )}
              </span>
              <select
                value={String(state.dur)}
                onChange={(e) => onUpdate({ dur: e.target.value })}
              >
                <option value="">Any duration</option>
                <option value="short">Under 4 min</option>
                <option value="medium">4 to 20 min</option>
                <option value="long">Over 20 min</option>
              </select>
            </label>

            <label className="filter-field">
              <span className="filter-label">
                Upload date
                {isClientOnly('date') && (
                  <small className="client-hint">Filters loaded results</small>
                )}
              </span>
              <select
                value={String(state.date)}
                onChange={(e) => onUpdate({ date: e.target.value })}
              >
                <option value="">Any time</option>
                <option value="today">Today</option>
                <option value="week">This week</option>
                <option value="month">This month</option>
                <option value="year">This year</option>
              </select>
            </label>
          </div>

          <div className="filter-toggles">
            <label className="filter-toggle">
              <input
                type="checkbox"
                checked={Boolean(state.live)}
                onChange={(e) => onUpdate({ live: e.target.checked })}
              />
              <span>Include live streams</span>
            </label>

            <label className="filter-toggle">
              <input
                type="checkbox"
                checked={Boolean(state.nsfw)}
                onChange={(e) => onUpdate({ nsfw: e.target.checked })}
              />
              <span>Show sensitive (NSFW) content</span>
            </label>
          </div>

          <div className="filter-footer">
            <span className="filter-count">
              {activeCount === 0
                ? 'No active filters'
                : `${activeCount} active ${activeCount === 1 ? 'filter' : 'filters'}`}
            </span>
            <div className="filter-footer-actions">
              <button
                type="button"
                className="filter-reset"
                disabled={activeCount === 0}
                onClick={onReset}
              >
                Reset
              </button>
              <button
                type="button"
                className="filter-done"
                onClick={() => {
                  setOpen(false);
                  btnRef.current?.focus();
                }}
              >
                Show results
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
