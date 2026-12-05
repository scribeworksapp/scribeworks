import { Tabs } from 'expo-router';
import { useTheme } from '../../src/theme';

// The three tabs of the phone app: Recordings (home), Sources and Settings. Each draws its own heading.
export default function TabsLayout() {
  const { colors } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.signalText,
        tabBarInactiveTintColor: colors.inkMuted,
        tabBarStyle: { backgroundColor: colors.panel, borderTopColor: colors.edge },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Recordings' }} />
      <Tabs.Screen name="sources" options={{ title: 'Sources' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
