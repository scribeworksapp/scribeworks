import * as Device from 'expo-device';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import type { SearchEntry, SectionModule } from '../../../settings/types';
import { useServices } from '../../../services/ServicesProvider';
import { radius, SettingsRow, space, Toggle, type, useTheme, useToast } from '../../../theme';
import { headStartBlock } from '../../../core/headStart/headStartBlock';
import { settingsSectionTestIds } from '../../screenTestIds';
import { useModelStore } from './modelControls';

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

// The head start settings and whether the head start can run with the selected model on this phone. The saved value is
// not shown or written before it has been read.
function useHeadStart() {
  const { headStartSettings } = useServices();
  const models = useModelStore();
  const [, rerender] = useState(0);
  const [ready, setReady] = useState(false);
  useEffect(() => headStartSettings.subscribe(() => rerender((n) => n + 1)), [headStartSettings]);
  useEffect(() => {
    let live = true;
    setReady(false);
    void headStartSettings.ready.then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, [headStartSettings]);
  const catalog = models.catalog();
  const selectedId = models.selectedId();
  const selected = catalog.find((m) => m.id === selectedId) ?? catalog[0];
  const block = headStartBlock({ model: selected, ramBytes: Device.totalMemory ?? null });
  return {
    headStartSettings,
    ready,
    block,
    shortName: selected.shortName,
    on: ready && headStartSettings.get().whileRecording,
  };
}

function headStartDescription(block: 'model' | 'memory' | null, shortName: string) {
  if (block === 'model')
    return `Not available with ${shortName}. Pick another speech model to use it.`;
  if (block === 'memory') return "This phone doesn't have enough memory for it.";
  const ending =
    Platform.OS === 'ios'
      ? 'Works while ScribeWorks is on the screen.'
      : 'Uses more battery while you record.';
  return `Results are ready sooner after you stop. ${ending}`;
}

function StartWhileRecordingRow() {
  const { headStartSettings, ready, block, shortName, on } = useHeadStart();
  const failed = useSaveFailed();
  return (
    <SettingsRow
      title="Start while recording"
      description={headStartDescription(block, shortName)}
      wrapDescription
      right={
        <Toggle
          accessibilityLabel="Start while recording"
          value={on}
          disabled={!ready || block !== null}
          onChange={(next) => headStartSettings.set({ whileRecording: next })}
          onError={failed}
        />
      }
    />
  );
}

function WhenToTranscribeRow() {
  const { block, on } = useHeadStart();
  return (
    <SettingsRow
      title="When to transcribe"
      description={
        on && block === null
          ? 'Starts while you record, finishes after you stop'
          : 'As soon as a recording stops'
      }
      wrapDescription
      value="Right away"
    />
  );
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
          <WhenToTranscribeRow />
        </SettingsAnchor>
        <SettingsAnchor rowId="when-it-runs.while-recording">
          <View style={divider}>
            <StartWhileRecordingRow />
          </View>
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
    rowId: 'when-it-runs.while-recording',
    title: 'Start while recording',
    description: 'Results are ready sooner after you stop',
    keywords: ['while recording', 'faster', 'sooner', 'head start', 'chunks'],
    Row: StartWhileRecordingRow,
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
