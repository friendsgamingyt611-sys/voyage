import { useEffect, useState } from 'react';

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

export type ColorMode = 'dark' | 'light';

export function useTheme() {
  const [mode, setMode] = useState<ColorMode>(() => {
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

  return { mode, setMode, themeId, setThemeId };
}
