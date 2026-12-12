import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import type { SearchEntry, SectionModule } from '../../../settings/types';
import { useServices } from '../../../services/ServicesProvider';
import { radius, SettingsRow, Toggle, useTheme, useToast } from '../../../theme';
import { settingsSectionTestIds } from '../../screenTestIds';
import { OptionSheet } from '../OptionSheet';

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

function UploadAudioRow() {
  const uploadSettings = useUploadSettings();
  const failed = useSaveFailed();
  return (
    <SettingsRow
      title="Upload audio"
      description="Off: only text is sent; speakers need audio"
      right={
        <Toggle
          accessibilityLabel="Upload audio"
          value={uploadSettings.get().uploadAudio}
          onChange={(next) => uploadSettings.set({ uploadAudio: next })}
          onError={failed}
        />
      }
    />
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

// P6b › Upload: whether audio goes too (D1), Wi-Fi only, and how long the phone keeps audio the server has.
export function UploadStorageSection() {
  const { colors } = useTheme();
  const uploadSettings = useUploadSettings();
  const failed = useSaveFailed();
  const [picking, setPicking] = useState(false);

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
          <UploadAudioRow />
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
              description="After it's on the server"
              value={keepLabel}
              chevron
              onPress={() => setPicking(true)}
            />
          </View>
        </SettingsAnchor>
      </View>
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
    description: 'Off: only text is sent; speakers need audio',
    keywords: ['privacy', 'text only', 'send'],
    Row: UploadAudioRow,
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
    description: "After it's on the server",
    keywords: ['storage', 'delete', 'space', 'days'],
  },
];

export const section: SectionModule = { Component: UploadStorageSection, search };

const styles = StyleSheet.create({
  root: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, overflow: 'hidden' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
});
