import { useState, type FC } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { LocalRecording } from '../../../core/recordings/types';
import {
  BottomSheet,
  Button,
  chromeText,
  Chip,
  fonts,
  radius,
  space,
  type,
  useTheme,
} from '../../../theme';
import { useServices } from '../../../services/ServicesProvider';

export interface PeopleSheetProps {
  rec: LocalRecording;
  onClose(): void;
}

type Pick = 'auto' | number;

// Auto, then 1 to 7, then 8 for "8+" (the most the join is asked for).
const picks: { key: Pick; label: string }[] = [
  { key: 'auto', label: 'Auto' },
  ...Array.from({ length: 7 }, (_, i) => ({ key: i + 1, label: String(i + 1) })),
  { key: 8, label: '8+' },
];

function peopleWords(pick: Pick): string {
  if (pick === 'auto') return 'Auto';
  return pick === 1 ? '1 person' : `${pick} people`;
}

// Changing People after the run (D11, D13): the only place the number is set. It says where the run happens and what
// stays, and nothing runs until the person confirms.
export const PeopleSheet: FC<PeopleSheetProps> = ({ rec, onClose }) => {
  const { colors } = useTheme();
  const { speakerRerun } = useServices();
  const [pick, setPick] = useState<Pick>(rec.speakers?.expected ?? 'auto');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The number a speaker the phone has not seen before gets: one after the ones found so far.
  const found = rec.speakers?.count;
  const newSpeaker = found === undefined ? null : found + 1;
  const where = speakerRerun.where(rec);
  const onServer = where === 'server';

  const run = async () => {
    if (running) return;
    setRunning(true);
    setError(null);
    try {
      await speakerRerun.rerun(rec.id, pick);
      onClose();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Something went wrong');
    } finally {
      setRunning(false);
    }
  };

  const title =
    pick === 'auto'
      ? 'Find the speakers again with Auto?'
      : `Find the speakers again with ${peopleWords(pick)}?`;
  const action = pick === 'auto' ? 'Find again with Auto' : `Find again with ${peopleWords(pick)}`;

  return (
    <BottomSheet open onClose={onClose} testID="people-sheet">
      <View style={styles.content}>
        <Text
          accessibilityRole="header"
          {...chromeText}
          style={[type.title, { color: colors.ink }]}
        >
          {title}
        </Text>

        <View style={styles.grid}>
          {picks.map((p) => (
            <Chip
              key={String(p.key)}
              label={p.label}
              selected={p.key === pick}
              disabled={running}
              onPress={() => setPick(p.key)}
            />
          ))}
        </View>

        <View style={[styles.note, { backgroundColor: colors.ground, borderColor: colors.edge }]}>
          <Text style={[type.body, { color: colors.ink }]}>
            {onServer ? (
              <>
                <Text style={styles.lead}>Runs on your server</Text>
                {" · the audio isn't on this phone any more · the transcript text stays as it is"}
              </>
            ) : (
              <>
                <Text style={styles.lead}>Runs on this phone</Text>
                {' · the transcript text stays as it is'}
              </>
            )}
          </Text>
          <Text style={[type.body, { color: colors.ink }]}>
            {`Names you gave stay with the voice they belong to.${
              newSpeaker === null ? '' : ` A new speaker shows as Speaker ${newSpeaker}.`
            }`}
          </Text>
        </View>

        {error ? (
          <View testID="people-error" accessibilityRole="alert" style={styles.errorRow}>
            <Text style={[type.small, { color: colors.danger }]}>
              {`Couldn't find the speakers again. ${error}.`}
            </Text>
            <Button variant="quiet" size="small" label="Try again" onPress={() => void run()} />
          </View>
        ) : null}

        <Button
          variant="primary"
          label={action}
          busyLabel="Finding speakers…"
          busy={running}
          onPress={() => void run()}
        />

        {onServer ? (
          <Text style={[type.small, styles.foot, { color: colors.inkMuted }]}>
            You'll see the new speakers after the next sync.
          </Text>
        ) : rec.serverId ? (
          <Text style={[type.small, styles.foot, { color: colors.inkMuted }]}>
            Already synced: your server gets the new speakers when it's done.
          </Text>
        ) : null}
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.edge, gap: space.m },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  note: { borderWidth: 1, borderRadius: radius.card, padding: space.m, gap: space.s },
  lead: { fontFamily: fonts.bold },
  errorRow: { gap: space.xs, alignItems: 'flex-start' },
  foot: { textAlign: 'center' },
});
