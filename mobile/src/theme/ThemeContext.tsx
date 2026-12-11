import React, { createContext, useContext } from 'react';
import { DARK_THEME, type AppTheme } from './tokens';

const ThemeContext = createContext<AppTheme>(DARK_THEME);

export interface ThemeProviderProps {
  theme?: AppTheme;
  children: React.ReactNode;
}

export function ThemeProvider({
  theme = DARK_THEME,
  children,
}: ThemeProviderProps) {
  return (
    <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): AppTheme {
  return useContext(ThemeContext);
}
