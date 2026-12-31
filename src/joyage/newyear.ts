import type { JoyageContext, JoyageInstance } from './index';
import './newyear.css';

function spark(cx: number, cy: number, tx: number, ty: number, color: string, delay: string): string {
  return `<circle class="joyage-spark" cx="${cx}" cy="${cy}" r="1.9" fill="${color}" style="--tx:${tx}px;--ty:${ty}px;--d:${delay}" />`;
}

function renderMarkHtml(): string {
  return `
    <svg
      class="brand-mark joyage-newyear-mark"
      width="30"
      height="30"
      viewBox="0 0 48 48"
      fill="none"
      stroke-width="5"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <path d="M11 9L39 24" stroke="var(--logo-blue)" />
      <path d="M39 24L11 39" stroke="var(--logo-orange)" />
      <path d="M11 39V9" stroke="var(--logo-edge)" />
      <circle cx="11" cy="9" r="7" fill="var(--logo-blue)" />
      <circle cx="11" cy="39" r="7" fill="var(--logo-neutral)" />
      <circle cx="39" cy="24" r="7" fill="var(--logo-orange)" />
      ${spark(11, 9, -7, -6, 'var(--logo-blue)', '0.1s')}
      ${spark(11, 9, 2, -9, 'var(--logo-orange)', '0.18s')}
      ${spark(11, 9, -9, 1, 'var(--logo-neutral)', '0.24s')}
      ${spark(39, 24, 9, -6, 'var(--logo-orange)', '0.35s')}
      ${spark(39, 24, 10, 4, 'var(--logo-blue)', '0.42s')}
      ${spark(39, 24, 3, 10, 'var(--logo-neutral)', '0.48s')}
      ${spark(11, 39, -8, 6, 'var(--logo-neutral)', '0.55s')}
      ${spark(11, 39, 3, 9, 'var(--logo-blue)', '0.62s')}
      ${spark(11, 39, -9, -2, 'var(--logo-orange)', '0.68s')}
    </svg>
  `;
}

export function mount(el: HTMLElement, initialCtx: JoyageContext): JoyageInstance {
  const prevHtml = el.innerHTML;
  const prevTitle = el.getAttribute('title');

  const update = (ctx: JoyageContext) => {
    const label = ctx.open
      ? `<span class="joyage-greeting">Happy New Year ${ctx.year}!</span>`
      : `<span class="brand-wordmark">Joyage</span>`;
    el.innerHTML = `${renderMarkHtml()}${label}`;
  };

  el.setAttribute('title', `Happy New Year ${initialCtx.year} from Joyage`);
  update(initialCtx);

  return {
    update,
    cleanup: () => {
      el.innerHTML = prevHtml;
      if (prevTitle === null) el.removeAttribute('title');
      else el.setAttribute('title', prevTitle);
    },
  };
}
