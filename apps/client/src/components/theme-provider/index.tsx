import {
  getLocalStorageItem,
  LocalStorageKey,
  setLocalStorageItem
} from '@/helpers/storage';
import { useMediaQuery } from '@sharkord/ui';
import { useEffect, useState } from 'react';

import {
  ThemeProviderContext,
  type TTheme,
  type TThemeProviderState
} from './context';

type ThemeProviderProps = {
  children: React.ReactNode;
  defaultTheme?: TTheme;
  storageKey?: LocalStorageKey;
};

function ThemeProvider({
  children,
  defaultTheme = 'system',
  storageKey = LocalStorageKey.VITE_UI_THEME,
  ...props
}: ThemeProviderProps) {
  const [theme, setTheme] = useState<TTheme>(
    () => (getLocalStorageItem(storageKey) as TTheme) || defaultTheme
  );

  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)');
  const systemTheme = prefersDark ? 'dark' : 'light';
  const resolvedTheme = theme === 'system' ? systemTheme : theme;

  useEffect(() => {
    const root = window.document.documentElement;

    root.classList.remove('light', 'dark');

    root.classList.add(resolvedTheme);
  }, [resolvedTheme]);

  const value: TThemeProviderState = {
    resolvedTheme,
    theme,
    setTheme: (theme: TTheme) => {
      setLocalStorageItem(storageKey, theme);
      setTheme(theme);
    }
  };

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      {children}
    </ThemeProviderContext.Provider>
  );
}

export { ThemeProvider };
