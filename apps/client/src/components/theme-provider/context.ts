import { createContext } from 'react';

export type TTheme = 'dark' | 'light' | 'system';

export type TThemeProviderState = {
  resolvedTheme: 'light' | 'dark';
  theme: TTheme;
  setTheme: (theme: TTheme) => void;
};

const initialState: TThemeProviderState = {
  resolvedTheme: 'dark',
  theme: 'system',
  setTheme: () => null
};

export const ThemeProviderContext =
  createContext<TThemeProviderState>(initialState);
