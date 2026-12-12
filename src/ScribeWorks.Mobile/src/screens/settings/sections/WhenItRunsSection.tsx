import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import type { SearchEntry, SectionModule } from '../../../settings/types';
import { useServices } from '../../../services/ServicesProvider';
import { radius, SettingsRow, space, Toggle, type, useTheme, useToast } from '../../../theme';
import { settingsSectionTestIds } from '../../screenTestIds';

// The locked-sync settings, redrawn whenever they change.
function useLockedSyncSettings() {
  const { lockedSyncSettings } = useServices();
  const [, rerender] = useState(0);
  useEffect(() => lockedSyncSettings.subscribe(() => rerender((n) => n + 1)), [lockedSyncSettings]);
  return lockedSyncSettings;
}

function useSaveFailed() {
  const toast = useToast();
  return () => toast.show("Couldn't save that. Try again.", { tone: 'error' });
}

function TranscribeAndUploadRow() {
  const lockedSyncSettings = useLockedSyncSettings();
  const failed = useSaveFailed();
  return (
    <SettingsRow
      title="While the phone is locked"
      description="Transcribe and upload without unlocking"
      wrapDescription
      right={
        <Toggle
          accessibilityLabel="While the phone is locked"
          value={lockedSyncSettings.get().transcribeWhileLocked}
          onChange={(next) => lockedSyncSettings.set({ transcribeWhileLocked: next })}
          onError={failed}
        />
      }
    />
  );
}

function OnlyWhileChargingRow() {
  const lockedSyncSettings = useLockedSyncSettings();
  const failed = useSaveFailed();
  return (
    <SettingsRow
      title="Only while charging"
      description="Saves battery; waits for a charger"
      right={
        <Toggle
          accessibilityLabel="Only while charging"
          value={lockedSyncSettings.get().onlyWhileCharging}
          onChange={(next) => lockedSyncSettings.set({ onlyWhileCharging: next })}
          onError={failed}
        />
      }
    />
  );
}

// Settings › When it runs: when transcription starts, whether recordings transcribe and upload with the screen off,
// and whether that waits for a charger.
export function WhenItRunsSection() {
  const { colors } = useTheme();
  const { lockedSync } = useServices();
  const ios = Platform.OS === 'ios';
  const divider = [styles.divider, { borderColor: colors.edge }];

  return (
    <View style={styles.group} testID={settingsSectionTestIds.lockedSync}>
      <View style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        <SettingsAnchor rowId="when-it-runs.when">
          <SettingsRow
            title="When to transcribe"
            description="As soon as a recording stops"
            value="Right away"
          />
        </SettingsAnchor>
        <SettingsAnchor rowId="when-it-runs.transcribe-upload">
          <View style={divider}>
            <TranscribeAndUploadRow />
          </View>
        </SettingsAnchor>
        <SettingsAnchor rowId="when-it-runs.only-charging">
          <View style={divider}>
            <OnlyWhileChargingRow />
          </View>
        </SettingsAnchor>
      </View>
      {ios && !lockedSync.continuedSupported() ? (
        <Text style={[type.small, styles.note, { color: colors.inkMuted }]}>
          Transcribing while locked needs iOS 26 or later. Older iPhones sync when you open the app.
        </Text>
      ) : null}
    </View>
  );
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'when-it-runs.when',
    title: 'When to transcribe',
    description: 'As soon as a recording stops',
    keywords: ['right away', 'schedule', 'transcribe'],
  },
  {
    rowId: 'when-it-runs.transcribe-upload',
    title: 'While the phone is locked',
    description: 'Transcribe and upload without unlocking',
    keywords: ['locked', 'screen off', 'background', 'transcribe and upload'],
    Row: TranscribeAndUploadRow,
  },
  {
    rowId: 'when-it-runs.only-charging',
    title: 'Only while charging',
    description: 'Saves battery; waits for a charger',
    keywords: ['battery', 'charger', 'power'],
    Row: OnlyWhileChargingRow,
  },
];

export const section: SectionModule = { Component: WhenItRunsSection, search };

const styles = StyleSheet.create({
  group: { gap: 0 },
  root: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, overflow: 'hidden' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  note: { paddingHorizontal: space.xs, paddingTop: space.s },
});
