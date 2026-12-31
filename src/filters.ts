import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  PEERTUBE_CATEGORY_LIST,
  computeTrendingScore,
  type DateWindow,
  type DurationBucket,
  type SearchQuery,
  type SortOption,
} from 'peertube-federated-search';

/* ---------- Static lists ---------- */
export const CATEGORIES = PEERTUBE_CATEGORY_LIST.map((c) => c.label);

/** Sidebar shows these; "More" opens the rest of CATEGORIES */
export const SIDEBAR_CATEGORIES = [
  'Science & Technology', 'Gaming', 'Music', 'Education', 'Entertainment', 'Films',
];

export const LANGUAGE_CODES = [
  'en', 'es', 'fr', 'de', 'it', 'pt', 'ru', 'ja', 'zh', 'ko',
  'ar', 'hi', 'nl', 'pl', 'tr', 'sv', 'uk', 'id', 'cs', 'el',
];

export const languageName = (code: string) =>
  new Intl.DisplayNames(undefined, { type: 'language' }).of(code) ?? code;

/* ---------- Types ---------- */
export interface FilterableVideo {
  id: string;
  instance: string;
  category?: string;
  language?: string;
  captionLanguages?: string[];
  durationSeconds?: number;
  publishedAt?: string;
  isLive?: boolean;
  nsfw?: boolean;
  views?: number;
  likes?: number | null;
  comments?: number | null;
}

export type ClientSortOption = SortOption;

type Val = string | boolean;
export type FilterKey =
  | 'q' | 'feed' | 'sort' | 'type' | 'cat' | 'lang' | 'sub' | 'inst' | 'dur' | 'date' | 'live' | 'nsfw';

interface FilterDef {
  label: string;
  url: string;
  param: string;
  def: Val;
  test?: (v: FilterableVideo, val: any) => boolean;
  chip?: (val: any) => string;
}

const DAY = 86_400_000;
const WINDOWS: Record<string, number> = { today: 1, week: 7, month: 30, year: 365 };

/**
 * Filter definitions shared across URL parsing, active chips, and client-side
 * safety filtering. Server-side support is declared dynamically by each provider's
 * `capabilities` inside `peertube-federated-search`.
 */
export const FILTERS: Record<FilterKey, FilterDef> = {
  q:    { label: 'Search',       url: 'q',    param: 'q',         def: '' },
  feed: { label: 'Feed',         url: 'feed', param: 'feed',      def: '' },
  sort: { label: 'Sort',         url: 'sort', param: 'sort',      def: '' },
  type: { label: 'Type',         url: 'type', param: 'type',      def: 'all',
          chip: x => (x === 'videos' ? 'Videos only' : 'Channels only') },
  cat:  { label: 'Category',     url: 'cat',  param: 'category',  def: '',
          test: (v, x) => v.category === x, chip: x => x },
  lang: { label: 'Language',     url: 'lang', param: 'language',  def: '',
          test: (v, x) => v.language === x, chip: x => (x ? languageName(x) : 'N/A') },
  sub:  { label: 'Subtitles',    url: 'sub',  param: 'subtitles', def: '',
          test: (v, x) => !!v.captionLanguages?.includes(x), chip: x => `${languageName(x)} subs` },
  inst: { label: 'Instance',     url: 'inst', param: 'instance',  def: '',
          test: (v, x) => v.instance === x, chip: x => x },
  dur:  { label: 'Duration',     url: 'dur',  param: 'duration',  def: '',
          test: (v, x) => {
            const s = v.durationSeconds ?? 0;
            return x === 'short' ? s < 240 : x === 'medium' ? s >= 240 && s <= 1200 : s > 1200;
          },
          chip: x => ({ short: 'Under 4 min', medium: '4–20 min', long: 'Over 20 min' } as Record<string, string>)[x] },
  date: { label: 'Uploaded',     url: 'date', param: 'date',      def: '',
          test: (v, x) => !!v.publishedAt && Date.now() - Date.parse(v.publishedAt) <= WINDOWS[x] * DAY,
          chip: x => ({ today: 'Today', week: 'This week', month: 'This month', year: 'This year' } as Record<string, string>)[x] },
  live: { label: 'Live streams', url: 'live', param: 'live',      def: true,
          test: (v, x) => x || !v.isLive, chip: () => 'No live streams' },
  nsfw: { label: 'Sensitive',    url: 'nsfw', param: 'nsfw',      def: false,
          test: (v, x) => x || !v.nsfw, chip: () => 'Sensitive shown' },
};

const KEYS = Object.keys(FILTERS) as FilterKey[];
export type FilterState = Record<FilterKey, Val>;

export const DEFAULT_LANG_KEY = 'voyage:v1:default-lang';

export function getDefaultLang(): string {
  try {
    const stored = localStorage.getItem(DEFAULT_LANG_KEY);
    return stored === null ? 'en' : stored;
  } catch {
    return 'en';
  }
}

export function setDefaultLang(code: string): void {
  try {
    localStorage.setItem(DEFAULT_LANG_KEY, code);
  } catch {
    // Ignore storage errors
  }
}

/* ---------- URL <-> state ---------- */
export function parseFilters(search: string): FilterState {
  const p = new URLSearchParams(search);
  const out = {} as FilterState;
  for (const k of KEYS) {
    const d = FILTERS[k];
    const raw = p.get(d.url);
    if (k === 'lang' && raw == null) {
      out[k] = getDefaultLang();
    } else {
      out[k] = raw == null ? d.def : typeof d.def === 'boolean' ? raw === '1' : raw;
    }
  }
  return out;
}

export function serializeFilters(s: FilterState): URLSearchParams {
  const p = new URLSearchParams();
  const defaultLang = getDefaultLang();
  for (const k of KEYS) {
    const d = FILTERS[k];
    if (k === 'lang') {
      if (s[k] !== defaultLang) p.set(d.url, String(s[k]));
    } else if (s[k] !== d.def && s[k] !== '') {
      p.set(d.url, typeof s[k] === 'boolean' ? (s[k] ? '1' : '0') : String(s[k]));
    }
  }
  return p;
}

/* ---------- Adapter query + cache key ---------- */
export const effectiveSort = (s: FilterState): SortOption =>
  ((s.sort as string) ||
    (s.q
      ? 'relevance'
      : s.feed === 'latest' || s.feed === 'all'
        ? 'newest'
        : 'trending')) as SortOption;

export function toSearchQuery(s: FilterState): SearchQuery {
  const q = String(s.q).trim();
  const cat = String(s.cat).trim();
  const lang = String(s.lang).trim();
  const sub = String(s.sub).trim();
  const inst = String(s.inst).trim();
  const dur = String(s.dur).trim() as DurationBucket | '';
  const date = String(s.date).trim() as DateWindow | '';

  return {
    q: q || undefined,
    sort: effectiveSort(s),
    category: cat || undefined,
    language: lang || undefined,
    subtitleLanguage: sub || undefined,
    instance: inst || undefined,
    duration: dur || undefined,
    date: date || undefined,
    includeLive: Boolean(s.live),
    includeNsfw: Boolean(s.nsfw),
  };
}

/** Normalised server-query cache key used as the React fetch dependency. */
export function cacheKey(s: FilterState): string {
  const q = toSearchQuery(s);
  const parts: Array<[string, string]> = [
    ['feed', String(s.feed ?? '')],
    ['q', q.q ?? ''],
    ['sort', q.sort ?? ''],
    ['category', q.category ?? ''],
    ['language', q.language ?? ''],
    ['instance', q.instance ?? ''],
    ['duration', q.duration ?? ''],
    ['date', q.date ?? ''],
    ['live', String(q.includeLive ?? true)],
    ['nsfw', String(q.includeNsfw ?? false)],
  ];
  return parts
    .filter(([, v]) => v !== '')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
}

/* ---------- Client-side filtering & sorting ---------- */
export function applyClientFilters<T extends FilterableVideo>(
  videos: T[],
  s: FilterState,
): T[] {
  const active = KEYS.filter((k) => FILTERS[k].test && s[k] !== FILTERS[k].def);
  const always: FilterKey[] = ['live', 'nsfw'];
  const keys = [...new Set([...active, ...always])];
  return videos.filter((v) => keys.every((k) => FILTERS[k].test!(v, s[k])));
}

export function applyClientSort<T extends FilterableVideo>(
  videos: T[],
  sort: string,
): T[] {
  if (!sort || sort === 'relevance') return videos;
  const copy = [...videos];
  if (sort === 'newest') {
    copy.sort((a, b) => Date.parse(b.publishedAt ?? '') - Date.parse(a.publishedAt ?? ''));
  } else if (sort === 'oldest') {
    copy.sort((a, b) => Date.parse(a.publishedAt ?? '') - Date.parse(b.publishedAt ?? ''));
  } else if (sort === 'views') {
    copy.sort((a, b) => (b.views ?? 0) - (a.views ?? 0));
  } else if (sort === 'likes') {
    copy.sort((a, b) => (b.likes ?? 0) - (a.likes ?? 0));
  } else if (sort === 'trending') {
    const now = Date.now();
    copy.sort(
      (a, b) =>
        computeTrendingScore(
          {
            views: b.views ?? 0,
            likes: b.likes ?? null,
            comments: b.comments ?? null,
            publishedAt: b.publishedAt ?? '',
          },
          now,
        ) -
        computeTrendingScore(
          {
            views: a.views ?? 0,
            likes: a.likes ?? null,
            comments: a.comments ?? null,
            publishedAt: a.publishedAt ?? '',
          },
          now,
        ),
    );
  }
  return copy;
}

/* ---------- Chips ---------- */
export function activeChips(s: FilterState) {
  const defaultLang = getDefaultLang();
  return KEYS.filter((k) => {
    if (!FILTERS[k].chip) return false;
    if (k === 'lang') return s[k] !== defaultLang;
    return s[k] !== FILTERS[k].def;
  }).map((k) => ({ key: k, label: FILTERS[k].chip!(s[k]) }));
}

/* ---------- Hook ---------- */
export function useFilters() {
  const [search, setSearch] = useState(() => window.location.search);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const on = () => {
      setSearch(window.location.search);
      setVersion((v) => v + 1);
    };
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);

  const state = useMemo(() => parseFilters(search), [search, version]);

  /** replace=true for typing (q), so Back doesn't step through every keystroke */
  const update = useCallback((patch: Partial<FilterState>, replace = false) => {
    const next = { ...parseFilters(window.location.search), ...patch };
    const qs = serializeFilters(next).toString();
    history[replace ? 'replaceState' : 'pushState'](
      null,
      '',
      window.location.pathname + (qs ? `?${qs}` : ''),
    );
    setSearch(window.location.search);
  }, []);

  const clear = useCallback(
    (key: FilterKey) =>
      update({ [key]: key === 'lang' ? getDefaultLang() : FILTERS[key].def }),
    [update],
  );
  const reset = useCallback(() => {
    const current = parseFilters(window.location.search);
    update({
      ...(Object.fromEntries(KEYS.map((k) => [k, FILTERS[k].def])) as FilterState),
      q: current.q,
      feed: current.feed,
      lang: getDefaultLang(),
    });
  }, [update]);

  const chips = useMemo(() => activeChips(state), [state]);
  const key = useMemo(() => cacheKey(state), [state]);
  const searchQuery = useMemo(() => toSearchQuery(state), [state]);

  return {
    state,
    update,
    clear,
    reset,
    chips,
    activeCount: chips.length,
    cacheKey: key,
    searchQuery,
  };
}
