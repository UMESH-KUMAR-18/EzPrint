/**
 * Light / dark / system theme for the whole app.
 *
 * Screens read colours through `useTheme()` and themed style sheets through `createStyles()`, never
 * by importing a palette, so one switch re-colours everything. The customer's choice is saved on the
 * phone and read synchronously at launch, so the app never flashes the wrong theme.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';

import { Themes, type AppTheme, type ColorScheme } from '@/constants/designTokens';
import { kv } from '@/lib/kv';

export type ThemeMode = 'system' | ColorScheme;

const MODE_KEY = 'ezprint.theme-mode';

interface ThemeContextValue {
  theme: AppTheme;
  /** What the customer picked; `system` follows the phone. */
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function savedMode(): ThemeMode {
  const saved = kv.getSync(MODE_KEY);
  return saved === 'light' || saved === 'dark' ? saved : 'system';
}

const noSubscription = () => () => undefined;
/** False while the web build hydrates server HTML (always light), true from then on and on phones. */
const useHydrated = () => useSyncExternalStore(noSubscription, () => true, () => false);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(savedMode);
  const device = useColorScheme();
  const hydrated = useHydrated();
  const wanted: ColorScheme = mode === 'system' ? (device === 'dark' ? 'dark' : 'light') : mode;
  const scheme: ColorScheme = hydrated ? wanted : 'light';

  // Native pieces (keyboard, system dialogs, pickers) follow the same choice.
  useEffect(() => {
    if (Platform.OS !== 'web') Appearance.setColorScheme(mode === 'system' ? 'auto' : mode);
  }, [mode]);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    kv.set(MODE_KEY, next).catch(() => undefined);
  }, []);

  const value = useMemo(() => ({ theme: Themes[scheme], mode, setMode }), [scheme, mode, setMode]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

function useThemeContext(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}

/** The active theme's `Palette` and `Elevation`. */
export function useTheme(): AppTheme {
  return useThemeContext().theme;
}

/** For the theme selector only. */
export function useThemeMode(): Pick<ThemeContextValue, 'mode' | 'setMode'> {
  const { mode, setMode } = useThemeContext();
  return { mode, setMode };
}

/**
 * A style sheet that follows the theme. Both versions are built once, when the module loads:
 *
 *   const useStyles = createStyles(({ Palette }) => StyleSheet.create({ card: { backgroundColor: Palette.surface } }));
 *   const styles = useStyles();
 */
export function createStyles<T>(build: (theme: AppTheme) => T): () => T {
  const sheets: Record<ColorScheme, T> = { light: build(Themes.light), dark: build(Themes.dark) };
  return function useStyles() {
    return sheets[useTheme().scheme];
  };
}
