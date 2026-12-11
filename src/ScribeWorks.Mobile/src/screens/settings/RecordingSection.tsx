import { useRouter, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { LockStartReadiness } from '../../core/recorder/LockStartSetup';
import { useServices } from '../../services/ServicesProvider';
import {
  radius,
  SectionHeader,
  SettingsRow,
  Toggle,
  useHapticsSetting,
  useTheme,
  useToast,
} from '../../theme';
import { settingsSectionTestIds } from '../screenTestIds';

// Settings › Recording (P6b): the lock-screen start row, which shows whether it is on and opens its setup page, and the
// haptics switch (D8, D23).
export function RecordingSection() {
  const { colors } = useTheme();
  const { lockStart } = useServices();
  const router = useRouter();
  const toast = useToast();
  const haptics = useHapticsSetting();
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
      <SectionHeader label="Recording" />
      <View style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        <SettingsRow
          icon="lock"
          title="Start from the lock screen"
          description="One tap on a locked phone"
          value={value}
          chevron={supported}
          disabled={!supported}
          onPress={() => router.push('/lock-screen-start')}
        />
        <View style={[styles.divider, { borderColor: colors.edge }]}>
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
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 0 },
  root: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, overflow: 'hidden' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
});
