import { Tabs } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettingsAttention } from '../../src/settings/attention';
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
  const attention = useSettingsAttention();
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
      {tabs.map(({ name, title, icon }, index) => {
        const dot = name === 'settings' && attention;
        return (
          <Tabs.Screen
            key={name}
            name={name}
            options={{
              title,
              // A label drawn by a component loses the bar's own "<Title>, tab, <n> of <count>" accessibility label.
              tabBarAccessibilityLabel: `${title}, tab, ${index + 1} of ${tabs.length}${dot ? ', needs attention' : ''}`,
              tabBarIcon: ({ color, size }) => (
                <View>
                  <Icon name={icon} color={color} size={size} />
                  {dot ? (
                    <View
                      testID="settings-tab-dot"
                      style={[
                        styles.dot,
                        { backgroundColor: colors.danger, borderColor: colors.panel },
                      ]}
                    />
                  ) : null}
                </View>
              ),
            }}
          />
        );
      })}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  dot: {
    position: 'absolute',
    top: -2,
    right: -4,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
  },
});
