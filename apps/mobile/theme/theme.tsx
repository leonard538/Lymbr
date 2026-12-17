import { createContext, useContext, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { palettes, type Palette } from './tokens';

const ThemeContext = createContext<{ colors: Palette; dark: boolean }>({
  colors: palettes.light,
  dark: false,
});

/** Follows the system light/dark setting (design.md section 9). */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const dark = useColorScheme() === 'dark';
  return (
    <ThemeContext.Provider value={{ colors: dark ? palettes.dark : palettes.light, dark }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
