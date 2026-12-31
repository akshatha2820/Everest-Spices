import { useCallback, useEffect, useState } from 'react';

const DEFAULT_STORAGE_KEY = 'trenzo_admin_theme';
const THEME_EVENT = 'everest-theme-change';

export function useTheme({ storageKey = DEFAULT_STORAGE_KEY, defaultTheme = 'dark' } = {}) {
  const [theme, setThemeState] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved === 'light' || saved === 'dark' ? saved : defaultTheme;
    } catch {
      return defaultTheme;
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(storageKey, theme);
    } catch {
      // Ignore storage quota errors
    }
  }, [theme, storageKey]);

  useEffect(() => {
    const handleSync = (event) => {
      if (event.detail?.storageKey === storageKey && (event.detail.theme === 'light' || event.detail.theme === 'dark')) {
        setThemeState(event.detail.theme);
      }
    };
    window.addEventListener(THEME_EVENT, handleSync);
    return () => window.removeEventListener(THEME_EVENT, handleSync);
  }, [storageKey]);

  const setTheme = useCallback(
    (next) => {
      setThemeState((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        const normalized = resolved === 'light' || resolved === 'dark' ? resolved : prev;
        window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: { storageKey, theme: normalized } }));
        return normalized;
      });
    },
    [storageKey]
  );

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, [setTheme]);

  return { theme, setTheme, toggleTheme };
}
