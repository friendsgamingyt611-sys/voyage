import type { JoyageContext, JoyageInstance } from './index';
import './nye.css';

function pad(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function getCountdownParts(targetMs: number): { h: string; m: string; s: string } {
  const left = Math.max(0, targetMs - Date.now());
  return {
    h: pad(left / 3_600_000),
    m: pad((left / 60_000) % 60),
    s: pad((left / 1_000) % 60),
  };
}

function pulseRing(cx: number, cy: number, color: string, delay: string): string {
  return `<circle class="joyage-pulse" cx="${cx}" cy="${cy}" r="14" fill="none" stroke="${color}" stroke-width="4" style="--d:${delay}" />`;
}

export function mount(el: HTMLElement, initialCtx: JoyageContext): JoyageInstance {
  const prevHtml = el.innerHTML;
  const prevTitle = el.getAttribute('title');
  const prevAriaLabel = el.getAttribute('aria-label');
  const midnightMs = new Date(initialCtx.year, 0, 1, 0, 0, 0, 0).getTime();

  let tickTimer: number | null = null;
  let currentOpen = initialCtx.open;

  el.innerHTML = `
    <span class="joyage-nye-mark">
      <svg class="joyage-nye-svg" viewBox="0 0 100 100" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        ${pulseRing(24, 22, 'var(--logo-blue)', '0s')}
        ${pulseRing(78, 50, 'var(--logo-orange)', '0.25s')}
        ${pulseRing(24, 78, 'var(--logo-neutral)', '0.5s')}
        <path d="M24 22L78 50" stroke="var(--logo-blue)" stroke-width="9" />
        <path d="M78 50L24 78" stroke="var(--logo-orange)" stroke-width="9" />
        <path d="M24 78V22" stroke="var(--logo-edge)" stroke-width="9" />
      </svg>
      <span class="joyage-nye-dot blue"><span data-part="h">00h</span></span>
      <span class="joyage-nye-dot orange"><span data-part="m">00m</span></span>
      <span class="joyage-nye-dot neutral"><span data-part="s">00s</span></span>
    </span>
    <span class="brand-wordmark">Joyage</span>
  `;

  const markEl = el.querySelector<HTMLElement>('.joyage-nye-mark');
  const hEl = el.querySelector<HTMLElement>('[data-part="h"]');
  const mEl = el.querySelector<HTMLElement>('[data-part="m"]');
  const sEl = el.querySelector<HTMLElement>('[data-part="s"]');

  const stopTick = () => {
    if (tickTimer !== null) {
      window.clearInterval(tickTimer);
      tickTimer = null;
    }
  };

  const updateClock = () => {
    const { h, m, s } = getCountdownParts(midnightMs);
    if (hEl) hEl.textContent = `${h}h`;
    if (mEl) mEl.textContent = `${m}m`;
    if (sEl) sEl.textContent = `${s}s`;
    el.setAttribute(
      'aria-label',
      currentOpen ? `${h} hours ${m} minutes ${s} seconds until ${initialCtx.year}` : 'Joyage logo',
    );
  };

  const update = (ctx: JoyageContext) => {
    currentOpen = ctx.open;
    markEl?.classList.toggle('is-open', currentOpen);
    updateClock();
    if (currentOpen) {
      if (tickTimer === null) tickTimer = window.setInterval(updateClock, 1000);
    } else {
      stopTick();
    }
  };

  el.setAttribute('title', `New Year's Eve — ${initialCtx.year} is almost here`);
  update(initialCtx);

  return {
    update,
    cleanup: () => {
      stopTick();
      el.innerHTML = prevHtml;
      if (prevTitle === null) el.removeAttribute('title');
      else el.setAttribute('title', prevTitle);
      if (prevAriaLabel === null) el.removeAttribute('aria-label');
      else el.setAttribute('aria-label', prevAriaLabel);
    },
  };
}
