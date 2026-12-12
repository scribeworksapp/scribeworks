import { NavigationBar } from 'expo-navigation-bar';
import { StatusBar } from 'expo-status-bar';
import { useTheme } from '../theme';

// The status bar and Android's navigation bar follow the app's theme. React Native sets the navigation bar's buttons and
// scrim once, at launch, and the activity is not recreated when the phone changes to dark mode (uiMode is in its
// configChanges), so the bar stayed light on dark screens (SCR-1202). This sets it again whenever the theme changes.
export function SystemBars() {
  const { scheme } = useTheme();
  return (
    <>
      <StatusBar style="auto" />
      <NavigationBar style={scheme === 'dark' ? 'dark' : 'light'} />
    </>
  );
}
