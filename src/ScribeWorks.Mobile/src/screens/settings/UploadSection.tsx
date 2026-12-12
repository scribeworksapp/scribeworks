import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useServices } from '../../services/ServicesProvider';
import { radius, SettingsRow, Toggle, useTheme, useToast } from '../../theme';
import { settingsSectionTestIds } from '../screenTestIds';
import { OptionSheet } from './OptionSheet';

// 0 keeps audio forever.
export const keepAudioOptions = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
  { days: 0, label: 'Forever' },
] as const;

// P6b › Upload: whether audio goes too (D1), Wi-Fi only, and how long the phone keeps audio the server has.
export function UploadSection() {
  const { colors } = useTheme();
  const toast = useToast();
  const { uploadSettings } = useServices();
  const [, rerender] = useState(0);
  const [picking, setPicking] = useState(false);
  useEffect(() => uploadSettings.subscribe(() => rerender((n) => n + 1)), [uploadSettings]);

  const { uploadAudio, useMobileData, keepAudioDays } = uploadSettings.get();
  const keepLabel = keepAudioOptions.find((o) => o.days === keepAudioDays)?.label ?? 'Custom';
  const divider = [styles.divider, { borderColor: colors.edge }];
  const failed = () => toast.show("Couldn't save that. Try again.", { tone: 'error' });

  return (
    <>
      <View
        style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
        testID={settingsSectionTestIds.upload}
      >
        <SettingsRow
          title="Upload audio"
          description="Off: only text is sent; speakers need audio"
          right={
            <Toggle
              accessibilityLabel="Upload audio"
              value={uploadAudio}
              onChange={(next) => uploadSettings.set({ uploadAudio: next })}
              onError={failed}
            />
          }
        />
        <View style={divider}>
          <SettingsRow
            title="Use mobile data"
            description="Otherwise waits for Wi-Fi"
            right={
              <Toggle
                accessibilityLabel="Use mobile data"
                value={useMobileData}
                onChange={(next) => uploadSettings.set({ useMobileData: next })}
                onError={failed}
              />
            }
          />
        </View>
        <View style={divider}>
          <SettingsRow
            title="Keep audio on phone"
            description="After it's on the server"
            value={keepLabel}
            chevron
            onPress={() => setPicking(true)}
          />
        </View>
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

const styles = StyleSheet.create({
  root: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, overflow: 'hidden' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
});
