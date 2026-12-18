import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import type { SearchEntry, SectionModule, SectionProps } from '../../../settings/types';
import { useSendsAudio } from '../../../serverTranscription/useSendsAudio';
import { useServerTranscription } from '../../../serverTranscription/useServerTranscription';
import { useServices } from '../../../services/ServicesProvider';
import { radius, SettingsRow, space, Toggle, useTheme, useToast } from '../../../theme';
import { settingsSectionTestIds } from '../../screenTestIds';
import { OptionSheet } from '../OptionSheet';
import { WhatLeavesSheet } from '../WhatLeavesSheet';
import { ImproveRow } from '../improve/ImproveRow';
import { useUploadAudioSwitch } from '../improve/useUploadAudioSwitch';

// 0 keeps audio forever.
export const keepAudioOptions = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
  { days: 0, label: 'Forever' },
] as const;

// The upload settings, redrawn whenever they change.
function useUploadSettings() {
  const { uploadSettings } = useServices();
  const [, rerender] = useState(0);
  useEffect(() => uploadSettings.subscribe(() => rerender((n) => n + 1)), [uploadSettings]);
  return uploadSettings;
}

function useSaveFailed() {
  const toast = useToast();
  return () => toast.show("Couldn't save that. Try again.", { tone: 'error' });
}

const uploadAudioDescription = 'Off keeps audio on this phone; only text is sent';
const uploadAudioServerNote = 'On for every recording while server transcription is on';

// P5 words the same switch for someone setting up: what it buys them. While the server transcribes, every recording's audio
// goes to it, so the switch shows on and locked, and the person's own setting is kept for when that ends.
function UploadAudioRow({ inStep }: { inStep?: boolean }) {
  const sendsAudio = useSendsAudio();
  const turnOff = useUploadAudioSwitch();
  const { inEffect } = useServerTranscription();
  const description = inEffect
    ? uploadAudioServerNote
    : inStep
      ? 'So you can play it on the web'
      : uploadAudioDescription;
  return (
    <>
      <SettingsRow
        title="Upload audio"
        description={description}
        wrapDescription={inEffect}
        right={
          <Toggle
            accessibilityLabel="Upload audio"
            accessibilityHint={inEffect ? uploadAudioServerNote : undefined}
            value={sendsAudio}
            disabled={inEffect}
            onChange={turnOff.onChange}
            onError={turnOff.onError}
          />
        }
      />
      {turnOff.sheet}
    </>
  );
}

function MobileDataRow() {
  const uploadSettings = useUploadSettings();
  const failed = useSaveFailed();
  return (
    <SettingsRow
      title="Use mobile data"
      description="Otherwise waits for Wi-Fi"
      right={
        <Toggle
          accessibilityLabel="Use mobile data"
          value={uploadSettings.get().useMobileData}
          onChange={(next) => uploadSettings.set({ useMobileData: next })}
          onError={failed}
        />
      }
    />
  );
}

// G3 › Upload & storage: whether audio goes too, Wi-Fi only, how long the phone keeps audio the server has, and the
// "What leaves this phone" page. A wizard step draws the page itself, above these rows, so the row is left out there.
export function UploadStorageSection({ step }: SectionProps) {
  const { colors } = useTheme();
  const uploadSettings = useUploadSettings();
  const failed = useSaveFailed();
  const [picking, setPicking] = useState(false);
  const [leavesOpen, setLeavesOpen] = useState(false);

  const { keepAudioDays } = uploadSettings.get();
  const keepLabel = keepAudioOptions.find((o) => o.days === keepAudioDays)?.label ?? 'Custom';
  const divider = [styles.divider, { borderColor: colors.edge }];

  return (
    <>
      <View
        style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
        testID={settingsSectionTestIds.upload}
      >
        <SettingsAnchor rowId="upload-storage.upload-audio">
          <UploadAudioRow inStep={step !== undefined} />
        </SettingsAnchor>
        <SettingsAnchor rowId="upload-storage.improve-transcription">
          <ImproveRow divider />
        </SettingsAnchor>
        <SettingsAnchor rowId="upload-storage.mobile-data">
          <View style={divider}>
            <MobileDataRow />
          </View>
        </SettingsAnchor>
        <SettingsAnchor rowId="upload-storage.keep-audio">
          <View style={divider}>
            <SettingsRow
              title="Keep audio on phone"
              description="After it's uploaded"
              value={keepLabel}
              chevron
              onPress={() => setPicking(true)}
            />
          </View>
        </SettingsAnchor>
      </View>
      {step ? null : (
        <SettingsAnchor rowId="upload-storage.what-leaves">
          <View
            style={[
              styles.root,
              styles.leaves,
              { backgroundColor: colors.panel, borderColor: colors.edge },
            ]}
          >
            <SettingsRow
              title="What leaves this phone"
              description="The same page as setup step 4"
              chevron
              onPress={() => setLeavesOpen(true)}
            />
          </View>
        </SettingsAnchor>
      )}
      <WhatLeavesSheet open={leavesOpen} onClose={() => setLeavesOpen(false)} />
      <OptionSheet
        open={picking}
        title="Keep audio on phone"
        selectedKey={String(keepAudioDays)}
        options={keepAudioOptions.map((o) => ({ key: String(o.days), label: o.label }))}
        onClose={() => setPicking(false)}
        onPick={(days) => {
          uploadSettings.set({ keepAudioDays: Number(days) }).catch(failed);
          setPicking(false);
        }}
      />
    </>
  );
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'upload-storage.upload-audio',
    title: 'Upload audio',
    description: uploadAudioDescription,
    keywords: ['privacy', 'text only', 'send', 'speakers'],
    Row: UploadAudioRow,
  },
  {
    rowId: 'upload-storage.improve-transcription',
    title: 'Help improve transcription',
    description: 'Lets this server learn from your recordings',
    keywords: ['training', 'corrections', 'correct words', 'speech model', 'opt in'],
  },
  {
    rowId: 'upload-storage.mobile-data',
    title: 'Use mobile data',
    description: 'Otherwise waits for Wi-Fi',
    keywords: ['wi-fi', 'wifi', 'cellular', 'data'],
    Row: MobileDataRow,
  },
  {
    rowId: 'upload-storage.keep-audio',
    title: 'Keep audio on phone',
    description: "After it's uploaded",
    keywords: ['storage', 'delete', 'space', 'days'],
  },
  {
    rowId: 'upload-storage.what-leaves',
    title: 'What leaves this phone',
    description: 'The same page as setup step 4',
    keywords: ['privacy', 'server', 'cloud', 'ai provider'],
  },
];

export const section: SectionModule = { Component: UploadStorageSection, search };

const styles = StyleSheet.create({
  root: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, overflow: 'hidden' },
  leaves: { marginTop: space.m },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
});
