/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, useTheme } from '../../theme';
import { settingsSectionTestIds } from '../screenTestIds';
import { OptionSheet } from './OptionSheet';

// 0 keeps audio forever.
export const keepAudioOptions = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
  { days: 0, label: 'Forever' },
] as const;

// P6 › Upload: whether audio goes too (D1), Wi-Fi only, and how long the phone keeps audio the server has.
export function UploadSection() {
  const { colors, scheme } = useTheme();
  const { uploadSettings } = useServices();
  const [, rerender] = useState(0);
  const [picking, setPicking] = useState(false);
  useEffect(() => uploadSettings.subscribe(() => rerender((n) => n + 1)), [uploadSettings]);

  const { uploadAudio, useMobileData, keepAudioDays } = uploadSettings.get();
  const keepLabel = keepAudioOptions.find((o) => o.days === keepAudioDays)?.label ?? 'Custom';
  const row = [styles.row, { borderColor: colors.edge }];
  const track = { false: colors.edge, true: colors.ok };
  const thumb = (on: boolean) => (on || scheme === 'light' ? '#ffffff' : colors.edgeStrong);

  return (
    <View
      style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
      testID={settingsSectionTestIds.upload}
    >
      <View style={row}>
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.ink }]}>Upload audio</Text>
          <Text style={[styles.desc, { color: colors.inkMuted }]}>
            Off keeps audio on this phone; only text is sent. Speakers need the audio.
          </Text>
        </View>
        <Switch
          accessibilityLabel="Upload audio"
          value={uploadAudio}
          trackColor={track}
          thumbColor={thumb(uploadAudio)}
          onValueChange={(value) => void uploadSettings.set({ uploadAudio: value })}
        />
      </View>
      <View style={row}>
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.ink }]}>Use mobile data</Text>
          <Text style={[styles.desc, { color: colors.inkMuted }]}>Otherwise waits for Wi-Fi</Text>
        </View>
        <Switch
          accessibilityLabel="Use mobile data"
          value={useMobileData}
          trackColor={track}
          thumbColor={thumb(useMobileData)}
          onValueChange={(value) => void uploadSettings.set({ useMobileData: value })}
        />
      </View>
      <Pressable
        accessibilityRole="button"
        style={[row, styles.last]}
        onPress={() => setPicking(true)}
      >
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.ink }]}>Keep audio on phone</Text>
          <Text style={[styles.desc, { color: colors.inkMuted }]}>
            After it&apos;s on the server
          </Text>
        </View>
        <Text style={[styles.value, { color: colors.inkMuted }]}>{keepLabel}</Text>
        <Icon name="forward" color={colors.inkMuted} size={22} />
      </Pressable>
      {picking ? (
        <OptionSheet
          title="Keep audio on phone"
          selectedKey={String(keepAudioDays)}
          options={keepAudioOptions.map((o) => ({ key: String(o.days), label: o.label }))}
          onClose={() => setPicking(false)}
          onPick={(days) => {
            void uploadSettings.set({ keepAudioDays: Number(days) });
            setPicking(false);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 20,
    gap: 12,
    borderBottomWidth: 1,
  },
  last: { borderBottomWidth: 0 },
  grow: { flex: 1 },
  title: { fontFamily: fonts.bold, fontSize: 18 },
  desc: { fontFamily: fonts.regular, fontSize: 16 },
  value: { fontFamily: fonts.regular, fontSize: 16 },
});
