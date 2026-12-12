import { useRouter, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import type { LockStartReadiness } from '../../../core/recorder/LockStartSetup';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import type { SearchEntry, SectionModule } from '../../../settings/types';
import { useServices } from '../../../services/ServicesProvider';
import {
  chromeText,
  Icon,
  radius,
  SettingsRow,
  space,
  Toggle,
  type,
  useHapticsSetting,
  useTheme,
  useToast,
} from '../../../theme';
import { settingsSectionTestIds } from '../../screenTestIds';

function HapticsRow() {
  const haptics = useHapticsSetting();
  const toast = useToast();
  return (
    <SettingsRow
      title="Haptics"
      description="A light tap when you start, stop or pick something"
      right={
        <Toggle
          accessibilityLabel="Haptics"
          value={haptics.enabled}
          onChange={haptics.setEnabled}
          onError={() => toast.show("Couldn't save that. Try again.", { tone: 'error' })}
        />
      }
    />
  );
}

// A read-only row for whether the system lets the lock-screen card show. Tapping opens the system setting.
function LockScreenCardRow() {
  const { colors } = useTheme();
  const { lockedSync } = useServices();
  const [cardAllowed, setCardAllowed] = useState<boolean | null>(null);
  // Read again whenever the app comes back to the front: the person may have just changed it in system settings.
  useEffect(() => {
    let live = true;
    const refresh = () =>
      void lockedSync.cardAllowed().then((allowed) => live && setCardAllowed(allowed));
    refresh();
    const sub = AppState.addEventListener('change', (state) => state === 'active' && refresh());
    return () => {
      live = false;
      sub.remove();
    };
  }, [lockedSync]);

  const cardName = Platform.OS === 'ios' ? 'Live Activities' : 'Notifications';
  return (
    <SettingsRow
      title="Lock-screen card"
      description={
        cardAllowed === null
          ? 'Shows "Recording" and the time, never titles.'
          : cardAllowed
            ? `${cardName} are on. Shows "Recording" and the time, never titles.`
            : `${cardName} are off. Tap to open the setting.`
      }
      onPress={() => lockedSync.openCardSettings()}
      right={
        cardAllowed === null ? null : (
          <View
            style={[styles.pill, { backgroundColor: cardAllowed ? colors.okSoft : colors.edge }]}
          >
            {cardAllowed ? <Icon name="check" color={colors.ok} size={14} /> : null}
            <Text
              {...chromeText}
              style={[type.caption, { color: cardAllowed ? colors.ok : colors.inkMuted }]}
            >
              {cardAllowed ? 'On' : 'Off'}
            </Text>
          </View>
        )
      }
    />
  );
}

// Settings › Recording: the lock-screen start row, which shows whether it is on and opens its setup page, the buttons
// and shortcuts page, the lock-screen card and the haptics switch (D8, D23).
export function RecordingStartSection() {
  const { colors } = useTheme();
  const { lockStart } = useServices();
  const router = useRouter();
  const [readiness, setReadiness] = useState<LockStartReadiness | null>(null);

  // Read again whenever the page comes back to the front: the setup page may have changed it.
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void lockStart.readiness().then((next) => live && setReadiness(next));
      return () => {
        live = false;
      };
    }, [lockStart]),
  );

  if (readiness === null) return null;
  const supported = readiness.supported;
  const value = !supported ? 'Needs iOS 18' : readiness.enabled ? 'On' : 'Off';
  const divider = [styles.divider, { borderColor: colors.edge }];

  return (
    <View style={styles.group} testID={settingsSectionTestIds.recording}>
      <View style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        <SettingsAnchor rowId="recording-start.lock-screen-start">
          <SettingsRow
            icon="lock"
            title="Start from the lock screen"
            description="One tap on a locked phone"
            value={value}
            chevron={supported}
            disabled={!supported}
            onPress={() => router.push('/lock-screen-start')}
          />
        </SettingsAnchor>
        <SettingsAnchor rowId="recording-start.buttons">
          <View style={divider}>
            <SettingsRow
              title="Buttons and shortcuts"
              description="Start a recording from a button or a shortcut"
              chevron
              onPress={() => router.push('/buttons-and-shortcuts')}
            />
          </View>
        </SettingsAnchor>
        <SettingsAnchor rowId="recording-start.lock-screen-card">
          <View style={divider}>
            <LockScreenCardRow />
          </View>
        </SettingsAnchor>
        <SettingsAnchor rowId="recording-start.haptics">
          <View style={divider}>
            <HapticsRow />
          </View>
        </SettingsAnchor>
      </View>
    </View>
  );
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'recording-start.lock-screen-start',
    title: 'Start from the lock screen',
    description: 'One tap on a locked phone',
    keywords: ['quick start', 'tile', 'widget'],
  },
  {
    rowId: 'recording-start.buttons',
    title: 'Buttons and shortcuts',
    description: 'Start a recording from a button or a shortcut',
    keywords: ['action button', 'volume', 'shortcut'],
  },
  {
    rowId: 'recording-start.lock-screen-card',
    title: 'Lock-screen card',
    description: 'Shows "Recording" and the time, never titles.',
    keywords: ['notifications', 'live activities', 'lock screen'],
  },
  {
    rowId: 'recording-start.haptics',
    title: 'Haptics',
    description: 'A light tap when you start, stop or pick something',
    keywords: ['vibration', 'tap', 'feedback'],
    Row: HapticsRow,
  },
];

export const section: SectionModule = { Component: RecordingStartSection, search };

const styles = StyleSheet.create({
  group: { gap: 0 },
  root: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, overflow: 'hidden' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.m,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
  },
});
