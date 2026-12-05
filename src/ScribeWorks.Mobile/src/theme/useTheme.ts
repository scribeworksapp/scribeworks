import { useColorScheme } from 'react-native';
import { darkColors, lightColors, type ThemeColors } from './tokens';

export type Theme = { scheme: 'light' | 'dark'; colors: ThemeColors };

// The colours for the system's light or dark setting (app.json: userInterfaceStyle "automatic").
export function useTheme(): Theme {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return { scheme, colors: scheme === 'dark' ? darkColors : lightColors };
}
