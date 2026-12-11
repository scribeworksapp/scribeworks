import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { chromeText, durations, fonts, Icon, size, type, useTheme } from '../../src/theme';

// The three tab screens, with the icon of each (the mock-ups' list, plug and gear glyphs).
const tabs = [
  { name: 'index', title: 'Recordings', icon: 'recordings' },
  { name: 'sources', title: 'Sources', icon: 'sources' },
  { name: 'settings', title: 'Settings', icon: 'settings' },
] as const;

// The three tabs of the phone app: Recordings (home), Sources and Settings. Each draws its own heading; the tab bar
// gives every scene the status bar's height on top, so no screen has to.
export default function TabsLayout() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.ground, paddingTop: insets.top },
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.inkMuted,
        // Tabs cross-fade (D6); Reduce Motion needs no change, a fade is already the reduced form.
        animation: 'fade',
        transitionSpec: { animation: 'timing', config: { duration: durations.fast } },
        tabBarStyle: {
          backgroundColor: colors.panel,
          borderTopColor: colors.edge,
          height: size.tabBar + insets.bottom,
        },
        tabBarLabel: ({ focused, color, children }) => (
          <Text
            style={{ ...type.caption, color, fontFamily: focused ? fonts.bold : fonts.medium }}
            {...chromeText}
          >
            {children}
          </Text>
        ),
      }}
    >
      {tabs.map(({ name, title, icon }, index) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            // A label drawn by a component loses the bar's own "<Title>, tab, <n> of <count>" accessibility label.
            tabBarAccessibilityLabel: `${title}, tab, ${index + 1} of ${tabs.length}`,
            tabBarIcon: ({ color, size }) => <Icon name={icon} color={color} size={size} />,
          }}
        />
      ))}
    </Tabs>
  );
}
