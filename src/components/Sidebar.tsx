import { useState } from 'react';
import { CATEGORIES, SIDEBAR_CATEGORIES } from '../filters';

interface SidebarProps {
  collapsed: boolean;
  activeCat: string;
  activeSort: string;
  onHome: () => void;
  onLatest: () => void;
  onSelectCategory: (cat: string) => void;
}

const EXTRA_CATEGORIES = CATEGORIES.filter(
  (c) => !SIDEBAR_CATEGORIES.includes(c),
);

export function Sidebar({
  collapsed,
  activeCat,
  activeSort,
  onHome,
  onLatest,
  onSelectCategory,
}: SidebarProps) {
  const [showMore, setShowMore] = useState(false);

  const isHome = !activeCat && activeSort !== 'newest';
  const isLatest = !activeCat && activeSort === 'newest';

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`} inert={collapsed}>
      <button
        type="button"
        className={`nav-item ${isHome ? 'active' : ''}`}
        onClick={onHome}
      >
        Home (trending)
      </button>

      <button
        type="button"
        className={`nav-item ${isLatest ? 'active' : ''}`}
        onClick={onLatest}
      >
        Latest
      </button>

      <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '6px 0' }} />

      <div className="sidebar-section-label">Categories</div>

      {SIDEBAR_CATEGORIES.map((cat) => (
        <button
          key={cat}
          type="button"
          className={`nav-item ${activeCat === cat ? 'active' : ''}`}
          onClick={() => onSelectCategory(cat)}
        >
          {cat}
        </button>
      ))}

      {showMore &&
        EXTRA_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            className={`nav-item ${activeCat === cat ? 'active' : ''}`}
            onClick={() => onSelectCategory(cat)}
          >
            {cat}
          </button>
        ))}

      <button
        type="button"
        className="nav-disclosure"
        aria-expanded={showMore}
        onClick={() => setShowMore((m) => !m)}
      >
        {showMore ? '▴ Show fewer' : `▾ Show ${EXTRA_CATEGORIES.length} more`}
      </button>
    </aside>
  );
}
