import { Stack, useRouter } from 'expo-router';
import { Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { chromeText, IconButton, type, useReduceMotion, useTheme } from '../theme';
import { animationFor, routeNames, routeRules, type RouteRule } from './routeRules';

// The ✕ of a task route (it slid up, so it closes down). With nothing behind it (a cold open on the route) it goes home.
function CloseButton() {
  const router = useRouter();
  return (
    <IconButton
      icon="close"
      accessibilityLabel="Close"
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
    />
  );
}

// The app's stack. Every route's motion comes from routeRules: drill-ins use the platform push with the native back
// button and swipe back (no custom back button), task routes slide up with a ✕, and Reduce Motion makes all of it a fade.
export function RootStack() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.ground },
        headerShadowVisible: false,
        headerTintColor: colors.ink,
        headerTitleAlign: 'left',
        // Native back: an arrow with no previous-screen label (iOS), as drawn.
        headerBackButtonDisplayMode: 'minimal',
        headerTitle: ({ children, tintColor }) => (
          <Text
            numberOfLines={1}
            style={[type.title, { color: tintColor ?? colors.ink }]}
            {...chromeText}
          >
            {children}
          </Text>
        ),
        contentStyle: { backgroundColor: colors.ground },
      }}
    >
      {routeNames.map((name) => {
        const rule: RouteRule = routeRules[name];
        const { kind, title } = rule;
        const animation = animationFor(kind, reduceMotion);
        if (kind === 'tab-root' || kind === 'handoff') {
          // The tabs draw their own headings; a sign-in hand-off draws nothing.
          return (
            <Stack.Screen key={name} name={name} options={{ headerShown: false, animation }} />
          );
        }
        // The route's title is the header's default; a screen that sets its own wins.
        // The stack routes sit under the navigation bar unless they are given its height; the tabs have a bar of their own,
        // and a route that docks a bar to the bottom pads it itself (SCR-1201: padding both put a strip under the player).
        const contentStyle = {
          backgroundColor: colors.ground,
          paddingBottom: rule.docksBottom ? 0 : insets.bottom,
        };
        return (
          <Stack.Screen
            key={name}
            name={name}
            options={
              kind === 'task'
                ? {
                    title,
                    contentStyle,
                    animation,
                    presentation: 'modal',
                    gestureEnabled: true,
                    headerLeft: () => <CloseButton />,
                  }
                : { title, contentStyle, animation, gestureEnabled: true }
            }
          />
        );
      })}
    </Stack>
  );
}
