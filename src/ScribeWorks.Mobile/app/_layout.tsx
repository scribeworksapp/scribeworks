import {
  NotoSans_400Regular,
  NotoSans_500Medium,
  NotoSans_600SemiBold,
  NotoSans_700Bold,
  useFonts,
} from '@expo-google-fonts/noto-sans';
import { Stack, useRouter } from 'expo-router';
import { Pressable, type ColorValue } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PipelineHost } from '../src/services/PipelineHost';
import { ServicesProvider } from '../src/services/ServicesProvider';
import { SessionGate } from '../src/services/SessionGate';
import { fonts, Icon, useTheme } from '../src/theme';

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

// The root of every route. The tabs draw their own headings; the stack routes set their own titles.
export default function RootLayout() {
  // The fonts load at startup. A failed load is not fatal: text falls back to the system font.
  const [fontsLoaded, fontError] = useFonts({
    NotoSans_400Regular,
    NotoSans_500Medium,
    NotoSans_600SemiBold,
    NotoSans_700Bold,
  });
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // The stack routes sit under the navigation bar unless they are given its height; the tabs have a bar of their own.
  const bottomInset = {
    contentStyle: { backgroundColor: colors.ground, paddingBottom: insets.bottom },
  };

  if (!fontsLoaded && !fontError) return null;
  return (
    <ServicesProvider>
      <PipelineHost />
      <SessionGate>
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
          <Stack.Screen name="record" options={bottomInset} />
          <Stack.Screen name="shared" options={bottomInset} />
          <Stack.Screen name="recording/[id]" options={bottomInset} />
          <Stack.Screen name="plaud/connect" options={bottomInset} />
          <Stack.Screen name="plaud/[id]" options={bottomInset} />
        </Stack>
      </SessionGate>
    </ServicesProvider>
  );
}
