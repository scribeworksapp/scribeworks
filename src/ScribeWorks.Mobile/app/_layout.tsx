import { NotoSans_400Regular } from '@expo-google-fonts/noto-sans/400Regular';
import { NotoSans_500Medium } from '@expo-google-fonts/noto-sans/500Medium';
import { NotoSans_600SemiBold } from '@expo-google-fonts/noto-sans/600SemiBold';
import { NotoSans_700Bold } from '@expo-google-fonts/noto-sans/700Bold';
import { useFonts } from '@expo-google-fonts/noto-sans/useFonts';
import { usePathname, useRouter } from 'expo-router';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import { useEffect, useRef } from 'react';
import * as SplashScreen from 'expo-splash-screen';
import { RootStack } from '../src/navigation/RootStack';
import { SystemBars } from '../src/navigation/SystemBars';
import { LockedSyncHost } from '../src/services/LockedSyncHost';
import { PipelineHost } from '../src/services/PipelineHost';
import { ServicesProvider } from '../src/services/ServicesProvider';
import { SetupLauncher } from '../src/setup/SetupLauncher';
import { SessionGate } from '../src/services/SessionGate';
import { firstSharedFile } from '../src/sources/file/shareIntake';
import { FeedbackRoot } from '../src/theme';

// Keep the splash screen up until the fonts are in (or failed), so no screen paints in the wrong font.
void SplashScreen.preventAutoHideAsync();

// A file shared in from another app opens P9, whichever screen the app was on. The provider at the root holds the intent
// (the hook alone only runs once P9 is mounted, and nothing else opens P9), and P9 reads it from the same context.
// It opens P9 once per shared file: leaving P9 with the back button (which doesn't reset the intent) must not bounce
// the person straight back to it.
function ShareIntentRedirect() {
  const router = useRouter();
  const pathname = usePathname();
  const { shareIntent } = useShareIntentContext();
  const sharedUri = firstSharedFile(shareIntent)?.uri;
  const opened = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!sharedUri || opened.current === sharedUri) return;
    opened.current = sharedUri;
    if (pathname !== '/shared') router.push('/shared');
  }, [sharedUri, pathname, router]);
  return null;
}

// The root of every route. The tabs draw their own headings; the stack routes set their own titles.
export default function RootLayout() {
  // The fonts load at startup. A failed load is not fatal: text falls back to the system font. The app always renders,
  // so a deep link (scribeworks://signed-in) that arrives while they load is not dropped.
  const [fontsLoaded, fontError] = useFonts({
    NotoSans_400Regular,
    NotoSans_500Medium,
    NotoSans_600SemiBold,
    NotoSans_700Bold,
  });
  useEffect(() => {
    if (fontsLoaded || fontError) void SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);
  return (
    <FeedbackRoot>
      <ShareIntentProvider>
        <ServicesProvider>
          <PipelineHost />
          <LockedSyncHost />
          <SessionGate>
            <ShareIntentRedirect />
            <SetupLauncher />
            <SystemBars />
            <RootStack />
          </SessionGate>
        </ServicesProvider>
      </ShareIntentProvider>
    </FeedbackRoot>
  );
}
