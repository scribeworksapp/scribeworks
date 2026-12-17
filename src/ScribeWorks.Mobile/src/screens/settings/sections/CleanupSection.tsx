import { modeLabelFor } from '../../../core/cleanup/modeLabel';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type {
  CleanupMode,
  CleanupOpenIn,
  CleanupSettingsRequest,
  CleanupSettingsView,
} from '../../../core/cleanup/types';
import { useServices } from '../../../services/ServicesProvider';
import {
  LiveText,
  radius,
  SettingsRow,
  space,
  Toggle,
  type,
  useTheme,
  useToast,
} from '../../../theme';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import type { SearchEntry, SectionModule } from '../../../settings/types';
import { settingsSectionTestIds } from '../../screenTestIds';
import { OptionSheet } from '../OptionSheet';

const openInOptions: { key: CleanupOpenIn; label: string }[] = [
  { key: 'clean', label: 'Clean' },
  { key: 'raw', label: 'Raw' },
];

// The clean-up settings from the server, and a save that shows the new value at once and puts the old one back if the
// save fails (the caller shows the toast). Nothing is set until the settings load; `failed` says they couldn't.
function useCleanupSettings() {
  const toast = useToast();
  const { api } = useServices();
  const [settings, setSettings] = useState<CleanupSettingsView | null>(null);
  const [failed, setFailed] = useState(false);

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

  const showSaveFailed = () =>
    toast.show("Couldn't save that. Check your connection and try again.", { tone: 'error' });

  const save = async (patch: CleanupSettingsRequest) => {
    if (!settings) return;
    const before = settings;
    setSettings({ ...before, ...patch });
    try {
      setSettings(await api.putCleanupSettings(patch));
    } catch (error) {
      setSettings(before);
      throw error;
    }
  };

  return { settings, failed, save, showSaveFailed };
}

function AutoCleanUpRow({
  settings,
  save,
  showSaveFailed,
}: {
  settings: CleanupSettingsView;
  save: (patch: CleanupSettingsRequest) => Promise<void>;
  showSaveFailed: () => void;
}) {
  return (
    <SettingsRow
      title="Clean up new recordings"
      description="With the server's AI model, after upload"
      wrapDescription
      right={
        <Toggle
          accessibilityLabel="Clean up new recordings"
          value={settings.autoCleanUp}
          onChange={(autoCleanUp) => save({ autoCleanUp })}
          onError={showSaveFailed}
        />
      }
    />
  );
}

// The same switch for a search result: it loads the settings itself and draws nothing until they're here.
function AutoCleanUpSearchRow() {
  const { settings, save, showSaveFailed } = useCleanupSettings();
  if (!settings) return null;
  return <AutoCleanUpRow settings={settings} save={save} showSaveFailed={showSaveFailed} />;
}

// P10: the Clean-up group of Settings, after Transcription, backed by C-S1. Nothing shows until the settings load;
// if they cannot be loaded the group says so instead of showing values it does not have.
export function CleanupSection() {
  const { colors } = useTheme();
  const { settings, failed, save, showSaveFailed } = useCleanupSettings();
  const [picking, setPicking] = useState<'mode' | 'openIn' | null>(null);

  if (!settings && !failed) return <View testID={settingsSectionTestIds.cleanup} />;

  const divider = [styles.divider, { borderColor: colors.edge }];
  // A default mode this build doesn't know shows the server's label and ticks nothing; the modes it can send are the
  // known ones.
  const modeLabel = settings ? modeLabelFor(settings.modes, settings.defaultMode) : undefined;
  const modeList = settings?.modes.map((m) => m.label).join(' · ');
  // The longest label, laid out unseen: the description beside it keeps its width and wraps the same whichever mode is set.
  const widestLabel = (settings?.modes ?? []).reduce(
    (a, m) => (m.label.length > a.length ? m.label : a),
    '',
  );
  const openInLabel = openInOptions.find((o) => o.key === settings?.openIn)?.label;
  const pickableModes = (settings?.modes ?? []).filter((m) => m.id !== 'unknown');

  return (
    <View style={styles.group} testID={settingsSectionTestIds.cleanup}>
      <View style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        {settings ? (
          <>
            <SettingsAnchor rowId="cleanup.auto">
              <AutoCleanUpRow settings={settings} save={save} showSaveFailed={showSaveFailed} />
            </SettingsAnchor>
            <SettingsAnchor rowId="cleanup.default-mode">
              <View style={divider}>
                <SettingsRow
                  title="Default mode"
                  description={modeList}
                  wrapDescription
                  right={
                    modeLabel === undefined ? null : (
                      <LiveText
                        text={modeLabel}
                        widest={widestLabel}
                        style={[type.small, styles.modeValue, { color: colors.inkMuted }]}
                      />
                    )
                  }
                  chevron
                  onPress={() => setPicking('mode')}
                />
              </View>
            </SettingsAnchor>
            <SettingsAnchor rowId="cleanup.show-first">
              <View style={divider}>
                <SettingsRow
                  title="Show first"
                  value={openInLabel}
                  chevron
                  onPress={() => setPicking('openIn')}
                />
              </View>
            </SettingsAnchor>
          </>
        ) : (
          <Text style={[type.small, styles.message, { color: colors.inkMuted }]}>
            {"Couldn't load the clean-up settings. They show here once the server answers."}
          </Text>
        )}
      </View>

      {settings ? (
        <OptionSheet
          open={picking === 'mode'}
          title="Default mode"
          selectedKey={settings.defaultMode}
          options={pickableModes.map((m) => ({
            key: m.id,
            label: m.label,
            detail: m.description,
          }))}
          onClose={() => setPicking(null)}
          onPick={(key) => {
            setPicking(null);
            save({ defaultMode: key as CleanupMode }).catch(showSaveFailed);
          }}
        />
      ) : null}
      {settings ? (
        <OptionSheet
          open={picking === 'openIn'}
          title="Show first"
          selectedKey={settings.openIn}
          options={openInOptions}
          onClose={() => setPicking(null)}
          onPick={(key) => {
            setPicking(null);
            save({ openIn: key as CleanupOpenIn }).catch(showSaveFailed);
          }}
        />
      ) : null}
    </View>
  );
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'cleanup.auto',
    title: 'Clean up new recordings',
    description: "With the server's AI model, after upload",
    keywords: ['ai', 'tidy', 'transcript', 'automatic'],
    Row: AutoCleanUpSearchRow,
  },
  {
    rowId: 'cleanup.default-mode',
    title: 'Default mode',
    description: 'How clean-up rewrites a transcript',
    keywords: ['clean-up', 'style'],
  },
  {
    rowId: 'cleanup.show-first',
    title: 'Show first',
    description: 'Open recordings on the clean or the raw transcript',
    keywords: ['clean', 'raw', 'open'],
  },
];

export const section: SectionModule = { Component: CleanupSection, search };

const styles = StyleSheet.create({
  group: { gap: 0 },
  root: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, overflow: 'hidden' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  message: { padding: space.l },
  modeValue: { textAlign: 'right' },
});
