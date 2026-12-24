import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { RecordingAiView } from '../../core/ai/AiApi';
import type { LocalRecording, Segment } from '../../core/recordings/types';
import { useServices } from '../../services/ServicesProvider';
import { BottomSheet, chromeText, fonts, mono, radius, space, type, useTheme } from '../../theme';
import { LanguagesRow } from './languages/LanguagesRow';
import { languageDetails } from './languages/languageSummary';
import type { TranscribedOn } from './transcribedOn';
import { WherePill } from '../settings/ai/WherePill';

export interface RecordingDetailsSheetProps {
  // Absent when the recording isn't on the server, so there is no AI part.
  serverId?: string;
  transcribed: TranscribedOn;
  rec: LocalRecording;
  segments: Segment[];
  onClose: () => void;
}

// P11: a recording's details sheet, opened from the ⋯ menu's Details item. The transcribed-on line comes from props;
// the AI part comes from the server and is left out when the recording isn't there or the call fails.
export function RecordingDetailsSheet({
  serverId,
  transcribed,
  rec,
  segments,
  onClose,
}: RecordingDetailsSheetProps) {
  const { colors } = useTheme();
  const { ai } = useServices();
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
  const languages = languageDetails(rec.languages, segments, rec.durationMs);
  const title = [type.body, { color: colors.ink, fontFamily: fonts.bold }];
  const desc = [type.small, { color: colors.inkMuted }];
  const figures = [type.small, { color: colors.inkMuted, fontFamily: mono }];

  return (
    <BottomSheet open onClose={onClose} title="Details" testID="recording-details" scroll>
      <View style={[styles.card, { borderColor: colors.edge }]}>
        <View style={[...row, tasks.length === 0 && !languages && styles.last]}>
          <View style={styles.grow}>
            <Text {...chromeText} style={title}>
              Transcribed
            </Text>
            <Text style={figures}>
              {transcribed.onServer
                ? `${transcribed.modelLabel} · on your server · ${transcribed.whenLabel}`
                : `${transcribed.modelLabel} · ${transcribed.whenLabel}`}
            </Text>
          </View>
          {transcribed.onServer ? null : <Text style={desc}>{transcribed.deviceLabel}</Text>}
        </View>
        <LanguagesRow rec={rec} segments={segments} last={tasks.length === 0} />
        {tasks.map((task, i) => (
          <View key={`${i}-${task.task}`} style={[...row, i === tasks.length - 1 && styles.last]}>
            <View style={styles.grow}>
              <Text {...chromeText} style={title}>
                {task.label}
              </Text>
              <Text style={desc}>{task.modelLabel}</Text>
              {task.waitingFor ? (
                <Text style={desc}>{`Waiting for ${task.waitingFor}`}</Text>
              ) : null}
              {task.tokensLabel ? (
                <Text style={figures}>
                  {task.costLabel ? `${task.tokensLabel} · ${task.costLabel}` : task.tokensLabel}
                </Text>
              ) : null}
              {task.task === 'summary' && languages?.main ? (
                <Text style={desc}>{`Written in ${languages.main}, the main language`}</Text>
              ) : null}
              {task.fallbackNote ? <Text style={desc}>{task.fallbackNote}</Text> : null}
              {task.splitNote ? <Text style={desc}>{task.splitNote}</Text> : null}
            </View>
            <WherePill where={task.where} />
          </View>
        ))}
      </View>
      {view?.totalLabel ? (
        <Text style={[...desc, styles.footer]}>
          {`Total ${view.totalLabel}`}
          {view.footnote ? `. ${view.footnote}` : ''}
        </Text>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: space.edge,
    borderWidth: 1,
    borderRadius: radius.card,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.l,
    paddingVertical: space.m,
    gap: space.m,
    borderBottomWidth: 1,
  },
  last: { borderBottomWidth: 0 },
  grow: { flex: 1 },
  footer: { paddingHorizontal: space.edge, paddingTop: space.m },
});
