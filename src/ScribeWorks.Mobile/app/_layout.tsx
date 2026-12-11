/* eslint-disable scribeworks/no-raw-pressable -- SCR-1133: removed when this file is brought into line */
import { NotoSans_400Regular } from '@expo-google-fonts/noto-sans/400Regular';
import { NotoSans_500Medium } from '@expo-google-fonts/noto-sans/500Medium';
import { NotoSans_600SemiBold } from '@expo-google-fonts/noto-sans/600SemiBold';
import { NotoSans_700Bold } from '@expo-google-fonts/noto-sans/700Bold';
import { useFonts } from '@expo-google-fonts/noto-sans/useFonts';
import { Stack, usePathname, useRouter } from 'expo-router';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import { useEffect, useRef } from 'react';
import { Pressable, type ColorValue } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LockedSyncHost } from '../src/services/LockedSyncHost';
import { PipelineHost } from '../src/services/PipelineHost';
import { ServicesProvider } from '../src/services/ServicesProvider';
import { SessionGate } from '../src/services/SessionGate';
import { firstSharedFile } from '../src/sources/file/shareIntake';
import { FeedbackRoot, fonts, Icon, useTheme } from '../src/theme';

// Keep the splash screen up until the fonts are in (or failed), so no screen paints in the wrong font.
void SplashScreen.preventAutoHideAsync();

// The mock-up's thin chevron in place of the platform's back arrow.
function BackButton({ color }: { color: ColorValue }) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={12}
      onPress={() => router.back()}
      style={{ marginRight: 8 }}
    >
      <Icon name="back" color={color} size={28} />
    </Pressable>
  );
}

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
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (fontsLoaded || fontError) void SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);
  // The stack routes sit under the navigation bar unless they are given its height; the tabs have a bar of their own.
  const bottomInset = {
    contentStyle: { backgroundColor: colors.ground, paddingBottom: insets.bottom },
  };

  return (
    <FeedbackRoot>
      <ShareIntentProvider>
        <ServicesProvider>
          <PipelineHost />
          <LockedSyncHost />
          <SessionGate>
            <ShareIntentRedirect />
            <StatusBar style="auto" />
            <Stack
              screenOptions={{
                headerStyle: { backgroundColor: colors.ground },
                headerShadowVisible: false,
                headerTintColor: colors.ink,
                headerTitleAlign: 'left',
                headerTitleStyle: { fontFamily: fonts.bold, color: colors.ink },
                headerLeft: ({ canGoBack, tintColor }) =>
                  canGoBack ? <BackButton color={tintColor ?? colors.ink} /> : null,
                contentStyle: { backgroundColor: colors.ground },
              }}
            >
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="sign-in" />
              <Stack.Screen name="signed-in" options={{ headerShown: false }} />
              <Stack.Screen name="entra-signed-in" options={{ headerShown: false }} />
              <Stack.Screen name="record" options={bottomInset} />
              <Stack.Screen name="shared" options={bottomInset} />
              <Stack.Screen name="vocabulary" options={bottomInset} />
              <Stack.Screen name="voice-profile" options={bottomInset} />
              <Stack.Screen name="voice-profile-read" options={bottomInset} />
              <Stack.Screen name="recording/[id]" options={bottomInset} />
              <Stack.Screen name="plaud/connect" options={bottomInset} />
              <Stack.Screen name="plaud/[id]" options={bottomInset} />
            </Stack>
          </SessionGate>
        </ServicesProvider>
      </ShareIntentProvider>
    </FeedbackRoot>
  );
}
