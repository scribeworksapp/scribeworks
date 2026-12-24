import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { AiSettingsView } from '../../../core/ai/AiApi';
import { useServices } from '../../../services/ServicesProvider';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import {
  sectionTestId,
  type SearchEntry,
  type SectionModule,
  type SectionProps,
} from '../../../settings/types';
import { radius, SettingsRow, space, type, useTheme } from '../../../theme';
import { AiProviderSetup } from '../AiProviderSetup';
import { WherePill } from '../ai/WherePill';

// P10: the "AI on your server" group of Settings, read-only. Nothing shows until the server answers; if it can't,
// the group says so instead of showing values it doesn't have.
export function AiServerSection({ step }: SectionProps) {
  const { colors } = useTheme();
  const { ai, adminSetup } = useServices();
  const [settings, setSettings] = useState<AiSettingsView | null>(null);
  const [failed, setFailed] = useState(false);
  // Whether an admin gets the setup form: null until the server answers; members and failures get the read-only rows.
  const [offerSetup, setOfferSetup] = useState<boolean | null>(null);

  const load = useCallback(() => {
    let live = true;
    ai.getAiSettings()
      .then((value) => live && setSettings(value))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [ai]);
  useEffect(load, [load]);

  useEffect(() => {
    let live = true;
    adminSetup
      .setup()
      .then((view) => live && setOfferSetup(view.aiProvider.show))
      .catch(() => live && setOfferSetup(false));
    return () => {
      live = false;
    };
  }, [adminSetup]);

  if (offerSetup === true) {
    return (
      <View testID={sectionTestId('ai-server')}>
        <SettingsAnchor rowId="ai-server.models">
          <AiProviderSetup
            step={step}
            onAlreadySetUp={() => {
              if (step) return;
              setOfferSetup(false);
              load();
            }}
            onSetUp={() => {
              // In a step the picks stay on screen under the form; Settings swaps to the read-only rows.
              if (step) return;
              setOfferSetup(false);
              load();
            }}
          />
        </SettingsAnchor>
      </View>
    );
  }

  if ((!settings && !failed) || offerSetup === null) {
    return (
      <View testID={sectionTestId('ai-server')}>
        <View testID="ai-server-section" />
      </View>
    );
  }

  // The Default row is the fallback for the other two, so the phone lists only the tasks that run.
  const tasks = settings?.tasks.filter((t) => t.task !== 'default') ?? [];

  return (
    <View testID={sectionTestId('ai-server')}>
      <View style={styles.group} testID="ai-server-section">
        <SettingsAnchor rowId="ai-server.models">
          <View style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
            {!settings ? (
              <Text style={[type.small, styles.message, { color: colors.inkMuted }]}>
                {"Couldn't load the AI settings. They show here once the server answers."}
              </Text>
            ) : settings.notSetUp ? (
              <View style={styles.message}>
                <Text style={[type.body, { color: colors.ink }]}>
                  {"AI isn't set up on your server"}
                </Text>
                {settings.notSetUpNote ? (
                  <Text style={[type.small, { color: colors.inkMuted }]}>
                    {settings.notSetUpNote}
                  </Text>
                ) : null}
              </View>
            ) : (
              tasks.map((task, i) => (
                <View
                  key={`${task.task}-${i}`}
                  style={i > 0 ? [styles.divider, { borderColor: colors.edge }] : undefined}
                >
                  <SettingsRow
                    title={task.taskLabel}
                    description={
                      task.model ? `${task.modelLabel} · ${task.providerName}` : 'No model yet'
                    }
                    right={task.where ? <WherePill where={task.where} /> : undefined}
                  />
                </View>
              ))
            )}
          </View>
        </SettingsAnchor>
        {settings ? (
          <Text style={[type.meta, styles.footer, { color: colors.inkMuted }]}>
            {`${settings.privacyNote} Change models on the web, in Settings › AI.`}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'ai-server.models',
    title: 'AI on your server',
    description: 'Which models clean up and summarise your recordings',
    keywords: ['model', 'openrouter', 'provider', 'summary', 'privacy', 'key'],
  },
];

export const section: SectionModule = { Component: AiServerSection, search };

const styles = StyleSheet.create({
  group: { gap: 0 },
  root: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, overflow: 'hidden' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  message: { padding: space.l },
  footer: { paddingHorizontal: space.xs, paddingTop: space.s },
});
