// Light/dark theme state: persisted user choice with system-preference fallback, plus a short
// `theme-transition` class on <html> so palette changes cross-fade smoothly (see index.css).
import { useCallback, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'avakit-theme';
const TRANSITION_CLASS = 'theme-transition';
const TRANSITION_MS = 360;

let transitionTimer: number | undefined;

function currentTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === 'dark' || value === 'light' ? value : null;
  } catch {
    return null;
  }
}

export function applyTheme(
  theme: Theme,
  options: { animate?: boolean; persist?: boolean } = {},
): void {
  const { animate = false, persist = false } = options;
  const root = document.documentElement;
  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Storage can be unavailable (private mode); the theme still applies for this page.
    }
  }
  if (transitionTimer !== undefined) {
    window.clearTimeout(transitionTimer);
    transitionTimer = undefined;
  }
  const update = () => {
    root.classList.toggle('dark', theme === 'dark');
  };
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!animate || reduceMotion) {
    root.classList.remove(TRANSITION_CLASS);
    update();
    return;
  }
  root.classList.add(TRANSITION_CLASS);
  // Flush styles so the transition rule is active before the palette changes.
  void root.offsetWidth;
  update();
  transitionTimer = window.setTimeout(() => {
    root.classList.remove(TRANSITION_CLASS);
    transitionTimer = undefined;
  }, TRANSITION_MS);
}

export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => currentTheme());

  useEffect(() => {
    // Follow OS light/dark changes until the user picks a theme explicitly.
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => {
      if (storedTheme() !== null) return;
      const next: Theme = e.matches ? 'dark' : 'light';
      applyTheme(next, { animate: true });
      setTheme(next);
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const toggleTheme = useCallback(() => {
    const next: Theme = currentTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(next, { animate: true, persist: true });
    setTheme(next);
  }, []);

  return [theme, toggleTheme];
}
