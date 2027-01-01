export interface JoyageContext {
  open: boolean;
  year: number;
  autoTriggered: boolean;
}

export interface JoyageInstance {
  update?: (ctx: JoyageContext) => void;
  cleanup?: () => void;
}

export interface JoyageModule {
  mount: (el: HTMLElement, ctx: JoyageContext) => JoyageInstance | (() => void) | void;
}

export interface JoyageEntry {
  from: string;
  to: string;
  /** Optional 4-digit year. When set, overrides recurring entries for the same date. */
  year?: number;
  /** Clicks required to unlock the second state. Once unlocked, clicks toggle directly. */
  unlockAfterClicks?: number | ((now: Date) => number);
  /** Optional local time at which the second state unlocks automatically. */
  unlockAt?: (now: Date) => Date | null;
  /** Optional duration (ms) to keep an auto-triggered state open before reverting. */
  autoRevertMs?: number;
  /** Optional entry to switch to live when `unlockAt` fires. */
  next?: () => Promise<JoyageModule>;
  load: () => Promise<JoyageModule>;
}

const getUpcomingYear = (now: Date) =>
  now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();

const nextMidnight = (now: Date) =>
  new Date(now.getFullYear() + 1, 0, 1, 0, 0, 0, 0);

const joyages: JoyageEntry[] = [
  // Add a year-specific entry here with `year: 2027` to override a recurring Joyage.
  {
    from: '12-31',
    to: '12-31',
    unlockAfterClicks: (now) => getUpcomingYear(now) % 100,
    unlockAt: nextMidnight,
    next: () => import('./newyear'),
    load: () => import('./nye'),
  },
  {
    from: '01-01',
    to: '01-01',
    unlockAfterClicks: (now) => getUpcomingYear(now) % 100,
    load: () => import('./newyear'),
  },
];

function matchesDate(entry: JoyageEntry, today: string): boolean {
  return entry.from <= entry.to
    ? today >= entry.from && today <= entry.to
    : today >= entry.from || today <= entry.to;
}

function resolveJoyage(now: Date): JoyageEntry | null {
  const today = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const currentYear = now.getFullYear();
  const specific = joyages.find((j) => j.year === currentYear && matchesDate(j, today));
  if (specific) return specific;
  return joyages.find((j) => j.year === undefined && matchesDate(j, today)) ?? null;
}

function normalizeInstance(raw: JoyageInstance | (() => void) | void): JoyageInstance {
  if (typeof raw === 'function') return { cleanup: raw };
  return raw ?? {};
}

export async function showJoyage(
  logoEl: HTMLElement,
  signal?: AbortSignal,
): Promise<(() => void) | null> {
  const now = new Date();
  const entry = resolveJoyage(now);
  if (!entry) return null;

  const year = getUpcomingYear(now);
  const requiredClicks =
    typeof entry.unlockAfterClicks === 'function'
      ? entry.unlockAfterClicks(now)
      : (entry.unlockAfterClicks ?? 0);

  let mod = await entry.load();
  if (signal?.aborted) return null;
  let open = false;
  let unlocked = requiredClicks <= 0;
  let taps = 0;
  let autoTriggered = false;
  let disposed = false;
  let unlockTimer: number | null = null;
  let revertTimer: number | null = null;

  let instance = normalizeInstance(mod.mount(logoEl, { open, year, autoTriggered }));

  const clearRevertTimer = () => {
    if (revertTimer !== null) {
      window.clearTimeout(revertTimer);
      revertTimer = null;
    }
  };

  const applyState = (nextOpen: boolean, nextAuto = false) => {
    open = nextOpen;
    autoTriggered = nextAuto;
    instance.update?.({ open, year, autoTriggered });
  };

  const onClick = () => {
    if (open) {
      clearRevertTimer();
      applyState(false);
      return;
    }
    if (unlocked) {
      applyState(true);
      return;
    }
    taps += 1;
    if (taps >= requiredClicks) {
      unlocked = true;
      taps = 0;
      applyState(true);
    } else {
      instance.update?.({ open: false, year, autoTriggered: false });
    }
  };

  logoEl.addEventListener('click', onClick);

  const targetTime = entry.unlockAt?.(now);
  if (targetTime) {
    const delay = targetTime.getTime() - Date.now();
    if (delay > 0) {
      unlockTimer = window.setTimeout(async () => {
        if (disposed || signal?.aborted) return;
        if (entry.next) {
          instance.cleanup?.();
          mod = await entry.next();
          if (disposed || signal?.aborted) return;
          unlocked = true;
          open = true;
          autoTriggered = true;
          instance = normalizeInstance(mod.mount(logoEl, { open, year, autoTriggered }));
        } else {
          unlocked = true;
          applyState(true, true);
        }
        clearRevertTimer();
        revertTimer = window.setTimeout(() => {
          if (disposed) return;
          applyState(false);
          revertTimer = null;
        }, entry.autoRevertMs ?? 10_000);
      }, delay);
    }
  }

  return () => {
    disposed = true;
    logoEl.removeEventListener('click', onClick);
    if (unlockTimer !== null) window.clearTimeout(unlockTimer);
    clearRevertTimer();
    instance.cleanup?.();
  };
}
