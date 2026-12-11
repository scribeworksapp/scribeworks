/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-modal, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RecordingAiView } from '../../core/ai/AiApi';
import { useServices } from '../../services/ServicesProvider';
import { fonts, useTheme } from '../../theme';
import { WherePill } from '../settings/ai/WherePill';

export interface RecordingDetailsSheetProps {
  // Absent when the recording isn't on the server, so there is no AI part.
  serverId?: string;
  transcribed: { deviceLabel: string; modelLabel: string; whenLabel: string };
  onClose: () => void;
}

// P11: a recording's details sheet, opened from the ⋯ menu's Details item. The transcribed-on line comes from props;
// the AI part comes from the server and is left out when the recording isn't there or the call fails.
export function RecordingDetailsSheet({
  serverId,
  transcribed,
  onClose,
}: RecordingDetailsSheetProps) {
  const { colors } = useTheme();
  const { ai } = useServices();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<RecordingAiView | null>(null);

  useEffect(() => {
    setView(null);
    if (!serverId) return;
    let live = true;
    ai.getRecordingAi(serverId)
      .then((value) => live && setView(value))
      // Details still help without the AI part, so a failed call shows the transcribed line alone.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [ai, serverId]);

  const row = [styles.row, { borderColor: colors.edge }];
  const tasks = view?.tasks ?? [];

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop} testID="recording-details">
        <Pressable
          accessibilityLabel="Close details"
          accessibilityRole="button"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.panel,
              borderColor: colors.edge,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.edgeStrong }]} />
          <ScrollView bounces={false}>
            <Text style={[styles.heading, { color: colors.ink }]}>Details</Text>
            <View style={[styles.card, { borderColor: colors.edge }]}>
              <View style={[...row, tasks.length === 0 && styles.last]}>
                <View style={styles.grow}>
                  <Text style={[styles.title, { color: colors.ink }]}>Transcribed</Text>
                  <Text style={[styles.mono, { color: colors.inkMuted }]}>
                    {`${transcribed.modelLabel} · ${transcribed.whenLabel}`}
                  </Text>
                </View>
                <Text style={[styles.desc, { color: colors.inkMuted }]}>
                  {transcribed.deviceLabel}
                </Text>
              </View>
              {tasks.map((task, i) => (
                <View key={task.task} style={[...row, i === tasks.length - 1 && styles.last]}>
                  <View style={styles.grow}>
                    <Text style={[styles.title, { color: colors.ink }]}>{task.label}</Text>
                    <Text style={[styles.desc, { color: colors.inkMuted }]}>{task.modelLabel}</Text>
                    {task.waitingFor ? (
                      <Text style={[styles.desc, { color: colors.inkMuted }]}>
                        {`Waiting for ${task.waitingFor}`}
                      </Text>
                    ) : null}
                    {task.tokensLabel ? (
                      <Text style={[styles.mono, { color: colors.inkMuted }]}>
                        {task.costLabel
                          ? `${task.tokensLabel} · ${task.costLabel}`
                          : task.tokensLabel}
                      </Text>
                    ) : null}
                    {task.fallbackNote ? (
                      <Text style={[styles.desc, { color: colors.inkMuted }]}>
                        {task.fallbackNote}
                      </Text>
                    ) : null}
                    {task.splitNote ? (
                      <Text style={[styles.desc, { color: colors.inkMuted }]}>
                        {task.splitNote}
                      </Text>
                    ) : null}
                  </View>
                  <WherePill where={task.where} />
                </View>
              ))}
            </View>
            {view?.totalLabel ? (
              <Text style={[styles.desc, styles.footer, { color: colors.inkMuted }]}>
                {`Total ${view.totalLabel}`}
                {view.footnote ? `. ${view.footnote}` : ''}
              </Text>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    maxHeight: '85%',
  },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginBottom: 16 },
  heading: { fontFamily: fonts.bold, fontSize: 22, marginBottom: 12 },
  card: { borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    gap: 12,
    borderBottomWidth: 1,
  },
  last: { borderBottomWidth: 0 },
  grow: { flex: 1 },
  title: { fontFamily: fonts.bold, fontSize: 18 },
  desc: { fontFamily: fonts.regular, fontSize: 16 },
  mono: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 16 },
  footer: { paddingHorizontal: 4, paddingTop: 12 },
});
