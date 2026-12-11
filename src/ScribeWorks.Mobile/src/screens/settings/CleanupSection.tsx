/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import type {
  CleanupMode,
  CleanupOpenIn,
  CleanupSettingsRequest,
  CleanupSettingsView,
} from '../../core/cleanup/types';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, useTheme } from '../../theme';
import { settingsSectionTestIds } from '../screenTestIds';
import { OptionSheet } from './OptionSheet';

const openInOptions: { key: CleanupOpenIn; label: string }[] = [
  { key: 'clean', label: 'Clean' },
  { key: 'raw', label: 'Raw' },
];

// P10: the Clean-up group of Settings, after Transcription, backed by C-S1. Nothing shows until the settings load;
// if they cannot be loaded the group says so instead of showing values it does not have.
export function CleanupSection() {
  const { colors, scheme } = useTheme();
  const { api } = useServices();
  const [settings, setSettings] = useState<CleanupSettingsView | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<'mode' | 'openIn' | null>(null);

  useEffect(() => {
    let live = true;
    api
      .getCleanupSettings()
      .then((value) => live && setSettings(value))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [api]);

  // Shows the new value at once, saves it, and puts the old value back with a message if the save fails.
  const change = async (patch: CleanupSettingsRequest) => {
    if (!settings) return;
    const before = settings;
    setError(null);
    setSettings({ ...before, ...patch });
    try {
      setSettings(await api.putCleanupSettings(patch));
    } catch {
      setSettings(before);
      setError("Couldn't save that. Check your connection and try again.");
    }
  };

  if (!settings && !failed) return <View testID={settingsSectionTestIds.cleanup} />;

  const row = [styles.row, { borderColor: colors.edge }];
  const modeLabel = settings?.modes.find((m) => m.id === settings.defaultMode)?.label;
  const openInLabel = openInOptions.find((o) => o.key === settings?.openIn)?.label;

  return (
    <View style={styles.group} testID={settingsSectionTestIds.cleanup}>
      <Text style={[styles.header, { color: colors.inkMuted }]}>CLEAN-UP · ON YOUR SERVER</Text>
      <View style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        {settings ? (
          <>
            <View style={row}>
              <View style={styles.grow}>
                <Text style={[styles.title, { color: colors.ink }]}>Clean up new recordings</Text>
                <Text style={[styles.desc, { color: colors.inkMuted }]}>
                  {"With the server's AI model, after upload"}
                </Text>
              </View>
              <Switch
                accessibilityLabel="Clean up new recordings"
                value={settings.autoCleanUp}
                trackColor={{ false: colors.edge, true: colors.ok }}
                thumbColor={
                  settings.autoCleanUp || scheme === 'light' ? '#ffffff' : colors.edgeStrong
                }
                onValueChange={(autoCleanUp) => void change({ autoCleanUp })}
              />
            </View>
            <Pressable accessibilityRole="button" style={row} onPress={() => setPicking('mode')}>
              <Text style={[styles.title, styles.grow, { color: colors.ink }]}>Default mode</Text>
              <Text style={[styles.value, { color: colors.inkMuted }]}>{modeLabel}</Text>
              <Icon name="forward" color={colors.inkMuted} size={22} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              style={[row, styles.last]}
              onPress={() => setPicking('openIn')}
            >
              <Text style={[styles.title, styles.grow, { color: colors.ink }]}>Show first</Text>
              <Text style={[styles.value, { color: colors.inkMuted }]}>{openInLabel}</Text>
              <Icon name="forward" color={colors.inkMuted} size={22} />
            </Pressable>
          </>
        ) : (
          <Text style={[styles.desc, styles.message, { color: colors.inkMuted }]}>
            {"Couldn't load the clean-up settings. They show here once the server answers."}
          </Text>
        )}
      </View>
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}

      {settings && picking === 'mode' ? (
        <OptionSheet
          title="Default mode"
          selectedKey={settings.defaultMode}
          options={settings.modes.map((m) => ({
            key: m.id,
            label: m.label,
            detail: m.description,
          }))}
          onClose={() => setPicking(null)}
          onPick={(key) => {
            setPicking(null);
            void change({ defaultMode: key as CleanupMode });
          }}
        />
      ) : null}
      {settings && picking === 'openIn' ? (
        <OptionSheet
          title="Show first"
          selectedKey={settings.openIn}
          options={openInOptions}
          onClose={() => setPicking(null)}
          onPick={(key) => {
            setPicking(null);
            void change({ openIn: key as CleanupOpenIn });
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  header: { fontFamily: fonts.bold, fontSize: 14, letterSpacing: 1, paddingHorizontal: 4 },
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
  message: { padding: 20 },
});
