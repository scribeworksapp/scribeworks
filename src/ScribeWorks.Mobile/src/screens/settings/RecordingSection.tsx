/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useRouter, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { LockStartReadiness } from '../../core/recorder/LockStartSetup';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, useTheme } from '../../theme';
import { settingsSectionTestIds } from '../screenTestIds';

// Settings › Recording (P10): one row that shows whether the lock-screen start is on and opens its setup page.
export function RecordingSection() {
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

  return (
    <View style={styles.group} testID={settingsSectionTestIds.recording}>
      <Text style={[styles.header, { color: colors.inkMuted }]}>RECORDING</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Start from the lock screen"
        disabled={!supported}
        style={[
          styles.row,
          { backgroundColor: colors.panel, borderColor: colors.edge },
          !supported && styles.disabled,
        ]}
        onPress={() => router.push('/lock-screen-start')}
      >
        <Icon name="lock" color={colors.inkMuted} size={24} />
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.ink }]}>Start from the lock screen</Text>
          <Text style={[styles.desc, { color: colors.inkMuted }]}>
            One tap on a locked phone starts recording
          </Text>
        </View>
        <Text style={[styles.value, { color: colors.inkMuted }]}>{value}</Text>
        {supported ? <Icon name="forward" color={colors.inkMuted} size={22} /> : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  header: { fontFamily: fonts.bold, fontSize: 14, letterSpacing: 1, paddingHorizontal: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  disabled: { opacity: 0.6 },
  grow: { flex: 1 },
  title: { fontFamily: fonts.bold, fontSize: 18 },
  desc: { fontFamily: fonts.regular, fontSize: 16 },
  value: { fontFamily: fonts.regular, fontSize: 16 },
});
