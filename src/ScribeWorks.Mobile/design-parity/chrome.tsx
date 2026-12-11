import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { chromeText, fonts, Icon, size, space, type, useTheme, type IconName } from '../src/theme';
import { harness, useHarnessVersion } from './harnessState';
import type { Scenario } from './scenario';

const tabs = [
  { key: 'recordings', label: 'Recordings', icon: 'recordings' },
  { key: 'sources', label: 'Sources', icon: 'sources' },
  { key: 'settings', label: 'Settings', icon: 'settings' },
] as const satisfies readonly { key: string; label: string; icon: IconName }[];

// The static chrome of a phone screen at the C1 sizes: a nav bar above (52 dp, or 56 on a tab root) and the tab bar below
// (58 dp). The screen sits between them in `parity-content`. The screen's own `Stack.Screen options` (title, headerRight)
// override the scenario's `nav.title`.
export function PhoneChrome({ scenario, children }: { scenario: Scenario; children: ReactNode }) {
  useHarnessVersion();
  const { nav, tabBar } = scenario;
  const { colors } = useTheme();
  return (
    <View style={styles.fill}>
      {nav ? <NavBar nav={nav} tabRoot={tabBar !== undefined} /> : null}
      <View style={[styles.fill, { backgroundColor: colors.ground }]} testID="parity-content">
        {children}
      </View>
      {tabBar ? <TabBar active={tabBar} /> : null}
    </View>
  );
}

function NavBar({ nav, tabRoot }: { nav: NonNullable<Scenario['nav']>; tabRoot: boolean }) {
  const { colors } = useTheme();
  const title = harness.nav.title ?? nav.title;
  return (
    <View
      testID="nav-bar"
      style={[
        styles.navBar,
        { height: tabRoot ? size.navBarTabRoot : size.navBar, backgroundColor: colors.ground },
      ]}
    >
      {nav.back ? (
        <View style={styles.back}>
          <Icon name="back" color={colors.ink} size={28} />
        </View>
      ) : null}
      <Text
        {...chromeText}
        numberOfLines={1}
        style={[tabRoot ? type.screen : type.title, styles.title, { color: colors.ink }]}
      >
        {title}
      </Text>
      {harness.nav.headerRight?.()}
    </View>
  );
}

function TabBar({ active }: { active: NonNullable<Scenario['tabBar']> }) {
  const { colors } = useTheme();
  return (
    <View
      testID="tab-bar"
      style={[
        styles.tabBar,
        { backgroundColor: colors.panel, borderTopColor: colors.edge, height: size.tabBar },
      ]}
    >
      {tabs.map(({ key, label, icon }) => {
        const color = key === active ? colors.ink : colors.inkMuted;
        return (
          <View key={key} style={styles.tab}>
            <Icon name={icon} color={color} size={24} />
            <Text
              {...chromeText}
              style={{
                fontSize: type.caption.fontSize,
                lineHeight: type.caption.lineHeight,
                fontFamily: key === active ? fonts.bold : fonts.medium,
                color,
              }}
            >
              {label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.edge,
    gap: space.m,
  },
  back: { marginLeft: -space.xs },
  title: { flex: 1 },
  headerRight: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#888' },
  tabBar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
});

// The screens of the chrome's own scenarios (areas/theme-chrome.ts): the harness proves itself on these.
// Sets its nav bar the way a route file does, with an inline headerRight, and re-renders on every harness touch as a
// screen using audio or share intent does: the bar must settle instead of looping.
export function TitleProbe() {
  useHarnessVersion();
  return (
    <View testID="screen-chrome-nav" style={styles.fill}>
      <Stack.Screen
        options={{
          title: 'Voice profile',
          headerRight: () => <View testID="probe-header-right" style={styles.headerRight} />,
        }}
      />
    </View>
  );
}

export function PlainProbe() {
  return <View testID="screen-chrome-tabs" style={styles.fill} />;
}

export function RowsProbe() {
  const { colors } = useTheme();
  return (
    <View testID="screen-chrome-rows" style={styles.fill}>
      {Array.from({ length: 14 }, (_, index) => (
        <View
          key={index}
          testID={`probe-row-${index}`}
          style={{ height: 100, borderBottomWidth: 1, borderColor: colors.edge }}
        />
      ))}
    </View>
  );
}

export function FontScaleProbe() {
  const { colors } = useTheme();
  const style = { fontSize: 20, lineHeight: 24, color: colors.ink };
  return (
    <View testID="screen-chrome-font-scale" style={{ padding: space.edge, gap: space.l }}>
      <Text {...chromeText} testID="probe-chrome-text" style={style}>
        Chrome text
      </Text>
      <Text testID="probe-body-text" style={style}>
        Body text
      </Text>
    </View>
  );
}
