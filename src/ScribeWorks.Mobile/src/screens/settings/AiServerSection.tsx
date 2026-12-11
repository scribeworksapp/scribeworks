/* eslint-disable scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { AiSettingsView } from '../../core/ai/AiApi';
import { useServices } from '../../services/ServicesProvider';
import { fonts, useTheme } from '../../theme';
import { WherePill } from './ai/WherePill';

// P10: the "AI on your server" group of Settings, read-only. Nothing shows until the server answers; if it can't,
// the group says so instead of showing values it doesn't have.
export function AiServerSection() {
  const { colors } = useTheme();
  const { ai } = useServices();
  const [settings, setSettings] = useState<AiSettingsView | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    ai.getAiSettings()
      .then((value) => live && setSettings(value))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [ai]);

  if (!settings && !failed) return <View testID="ai-server-section" />;

  // The Default row is the fallback for the other two, so the phone lists only the tasks that run.
  const tasks = settings?.tasks.filter((t) => t.task !== 'default') ?? [];

  return (
    <View style={styles.group} testID="ai-server-section">
      <Text style={[styles.header, { color: colors.inkMuted }]}>AI ON YOUR SERVER</Text>
      <View style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        {!settings ? (
          <Text style={[styles.desc, styles.message, { color: colors.inkMuted }]}>
            {"Couldn't load the AI settings. They show here once the server answers."}
          </Text>
        ) : settings.notSetUp ? (
          <View style={styles.message}>
            <Text style={[styles.title, { color: colors.ink }]}>
              {"AI isn't set up on your server"}
            </Text>
            {settings.notSetUpNote ? (
              <Text style={[styles.desc, { color: colors.inkMuted }]}>{settings.notSetUpNote}</Text>
            ) : null}
          </View>
        ) : (
          tasks.map((task, i) => (
            <View
              key={task.task}
              style={[
                styles.row,
                { borderColor: colors.edge },
                i === tasks.length - 1 && styles.last,
              ]}
            >
              <View style={styles.grow}>
                <Text style={[styles.title, { color: colors.ink }]}>{task.taskLabel}</Text>
                <Text style={[styles.desc, { color: colors.inkMuted }]}>
                  {task.model ? `${task.modelLabel} · ${task.providerName}` : 'No model yet'}
                </Text>
              </View>
              {task.where ? <WherePill where={task.where} /> : null}
            </View>
          ))
        )}
      </View>
      {settings ? (
        <Text style={[styles.desc, styles.footer, { color: colors.inkMuted }]}>
          {`${settings.privacyNote} Change models on the web, in Settings › AI.`}
        </Text>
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
  message: { padding: 20 },
  footer: { paddingHorizontal: 4 },
});
