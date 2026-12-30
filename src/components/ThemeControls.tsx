import { useEffect, useRef, useState } from 'react';
import {
  LANGUAGE_CODES,
  getDefaultLang,
  languageName,
  setDefaultLang,
} from '../filters';

interface ThemeTone {
  accent: string;
  accentInk: string;
  grad: string;
}

export interface ThemePreset {
  id: string;
  name: string;
  dark: ThemeTone;
  light: ThemeTone;
}

export const THEMES: ThemePreset[] = [
  {
    id: 'graphite',
    name: 'Graphite & Mist',
    dark: {
      accent: '#8fa8d6',
      accentInk: '#0f1420',
      grad: 'linear-gradient(135deg, #8fa8d6, #b79ad6)',
    },
    light: {
      accent: '#4a6494',
      accentInk: '#ffffff',
      grad: 'linear-gradient(135deg, #4a6494, #705594)',
    },
  },
  {
    id: 'tubered',
    name: 'TubeRed',
    dark: {
      accent: '#d9233c',
      accentInk: '#ffffff',
      grad: 'linear-gradient(135deg, #d9233c, #b91c30)',
    },
    light: {
      accent: '#c8142b',
      accentInk: '#ffffff',
      grad: 'linear-gradient(135deg, #c8142b, #9f1224)',
    },
  },
  {
    id: 'retro',
    name: 'Retro Amber',
    dark: {
      accent: '#f2a65a',
      accentInk: '#1a1209',
      grad: 'linear-gradient(135deg, #f2a65a, #e4572e)',
    },
    light: {
      accent: '#b85c1a',
      accentInk: '#ffffff',
      grad: 'linear-gradient(135deg, #b85c1a, #b83b1a)',
    },
  },
  {
    id: 'aesthetic',
    name: 'Aesthetic Lilac',
    dark: {
      accent: '#c084fc',
      accentInk: '#170d26',
      grad: 'linear-gradient(135deg, #c084fc, #818cf8)',
    },
    light: {
      accent: '#7c3aed',
      accentInk: '#ffffff',
      grad: 'linear-gradient(135deg, #7c3aed, #4f46e5)',
    },
  },
  {
    id: 'cherry-red',
    name: 'Cherry Red',
    dark: {
      accent: '#e11d48',
      accentInk: '#ffffff',
      grad: 'linear-gradient(135deg, #e11d48, #fb7185)',
    },
    light: {
      accent: '#be123c',
      accentInk: '#ffffff',
      grad: 'linear-gradient(135deg, #be123c, #e11d48)',
    },
  },
  {
    id: 'cherry-pink',
    name: 'Cherry Pink',
    dark: {
      accent: '#ec4899',
      accentInk: '#ffffff',
      grad: 'linear-gradient(135deg, #ec4899, #f472b6)',
    },
    light: {
      accent: '#be185d',
      accentInk: '#ffffff',
      grad: 'linear-gradient(135deg, #be185d, #db2777)',
    },
  },
  {
    id: 'sage',
    name: 'Mint Sage',
    dark: {
      accent: '#34d399',
      accentInk: '#081c15',
      grad: 'linear-gradient(135deg, #34d399, #10b981)',
    },
    light: {
      accent: '#0f766e',
      accentInk: '#ffffff',
      grad: 'linear-gradient(135deg, #0f766e, #059669)',
    },
  },
  {
    id: 'adwaita',
    name: 'Adwaita',
    dark: {
      accent: '#3584e4',
      accentInk: '#ffffff',
      grad: 'linear-gradient(135deg, #3584e4, #62a0ea)',
    },
    light: {
      accent: '#1c71d8',
      accentInk: '#ffffff',
      grad: 'linear-gradient(135deg, #1c71d8, #3584e4)',
    },
  },
  {
    id: 'gtk-orange',
    name: 'GTK Orange',
    dark: {
      accent: '#e95420',
      accentInk: '#ffffff',
      grad: 'linear-gradient(135deg, #e95420, #f37244)',
    },
    light: {
      accent: '#d14414',
      accentInk: '#ffffff',
      grad: 'linear-gradient(135deg, #d14414, #e95420)',
    },
  },
];

const MODE_KEY = 'voyage:v1:mode';
const THEME_KEY = 'voyage:v1:theme';

export function ThemeControls() {
  const [mode, setMode] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem(MODE_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [themeId, setThemeId] = useState<string>(() => {
    try {
      return localStorage.getItem(THEME_KEY) || 'graphite';
    } catch {
      return 'graphite';
    }
  });

  const [open, setOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [defaultLang, setDefaultLangState] = useState<string>(() => getDefaultLang());
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.dataset.mode = mode;
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  }, [mode]);

  useEffect(() => {
    const preset = THEMES.find((t) => t.id === themeId) ?? THEMES[0];
    const tone = preset[mode];
    const root = document.documentElement.style;
    root.setProperty('--accent', tone.accent);
    root.setProperty('--accent-ink', tone.accentInk);
    root.setProperty('--grad', tone.grad);
    try {
      localStorage.setItem(THEME_KEY, preset.id);
    } catch {
      // Ignore storage errors
    }
  }, [themeId, mode]);

  useEffect(() => {
    if (!open && !langOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setLangOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setLangOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, langOpen]);

  const handleSelectDefaultLang = (code: string) => {
    setDefaultLang(code);
    setDefaultLangState(code);
    setLangOpen(false);
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  const activeTheme = THEMES.find((t) => t.id === themeId) ?? THEMES[0];

  return (
    <div className="theme-controls" ref={wrapRef}>
      <div className="theme-picker-wrap">
        <button
          type="button"
          className="theme-btn"
          onClick={() => {
            setLangOpen((o) => !o);
            setOpen(false);
          }}
          aria-expanded={langOpen}
          aria-haspopup="listbox"
          title="Default language"
        >
          {defaultLang ? defaultLang.toUpperCase() : 'N/A'}
        </button>

        {langOpen && (
          <div
            className="theme-popover"
            style={{ maxHeight: 280, overflowY: 'auto' }}
            role="listbox"
            aria-label="Default language"
          >
            <button
              type="button"
              role="option"
              aria-selected={defaultLang === ''}
              className={`theme-option ${defaultLang === '' ? 'selected' : ''}`}
              onClick={() => handleSelectDefaultLang('')}
            >
              <span>N/A (Any language)</span>
            </button>
            {LANGUAGE_CODES.map((code) => (
              <button
                key={code}
                type="button"
                role="option"
                aria-selected={defaultLang === code}
                className={`theme-option ${defaultLang === code ? 'selected' : ''}`}
                onClick={() => handleSelectDefaultLang(code)}
              >
                <span style={{ fontWeight: 600, minWidth: 24 }}>
                  {code.toUpperCase()}
                </span>
                <span>{languageName(code)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <button
        type="button"
        className="theme-btn"
        onClick={() => setMode((m) => (m === 'dark' ? 'light' : 'dark'))}
        aria-label={`Switch to ${mode === 'dark' ? 'light' : 'dark'} mode`}
        title={`Switch to ${mode === 'dark' ? 'light' : 'dark'} mode`}
      >
        {mode === 'dark' ? '☀' : '☾'}
      </button>

      <div className="theme-picker-wrap">
        <button
          type="button"
          className="theme-btn theme-color-btn"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-haspopup="listbox"
          title="Choose theme color"
        >
          <span
            className="theme-swatch"
            style={{ background: activeTheme[mode].grad }}
            aria-hidden="true"
          />
          <span>Theme</span>
        </button>

        {open && (
          <div className="theme-popover" role="listbox" aria-label="Theme colors">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                role="option"
                aria-selected={t.id === themeId}
                className={`theme-option ${t.id === themeId ? 'selected' : ''}`}
                onClick={() => {
                  setThemeId(t.id);
                  setOpen(false);
                }}
              >
                <span
                  className="theme-swatch"
                  style={{ background: t[mode].grad }}
                  aria-hidden="true"
                />
                <span>{t.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
