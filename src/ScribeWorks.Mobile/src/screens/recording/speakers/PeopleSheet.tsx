/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-modal, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useState, type FC } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LocalRecording } from '../../../core/recordings/types';
import { fonts, useTheme } from '../../../theme';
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
  const insets = useSafeAreaInsets();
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
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop} testID="people-sheet">
        <Pressable
          accessibilityLabel="Close"
          accessibilityRole="button"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <View style={[styles.sheet, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
          <View style={[styles.handle, { backgroundColor: colors.edgeStrong }]} />
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) }]}
          >
            <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
              {title}
            </Text>

            <View style={styles.grid}>
              {picks.map((p) => {
                const selected = p.key === pick;
                return (
                  <Pressable
                    key={String(p.key)}
                    accessibilityRole="radio"
                    accessibilityLabel={p.label}
                    accessibilityState={{ selected }}
                    disabled={running}
                    onPress={() => setPick(p.key)}
                    style={[
                      styles.cell,
                      p.key === 'auto' && styles.auto,
                      {
                        borderColor: colors.edge,
                        backgroundColor: selected ? colors.ink : colors.panel,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: selected ? colors.panel : colors.ink,
                        fontFamily: fonts.bold,
                        fontSize: 18,
                      }}
                    >
                      {p.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View
              style={[styles.note, { backgroundColor: colors.ground, borderColor: colors.edge }]}
            >
              <Text style={[styles.body, { color: colors.ink }]}>
                {onServer ? (
                  <>
                    <Text style={styles.lead}>Runs on your server</Text>
                    {
                      " · the audio isn't on this phone any more · the transcript text stays as it is"
                    }
                  </>
                ) : (
                  <>
                    <Text style={styles.lead}>Runs on this phone</Text>
                    {' · the transcript text stays as it is'}
                  </>
                )}
              </Text>
              <Text style={[styles.body, { color: colors.ink }]}>
                {`Names you gave stay with the voice they belong to.${
                  newSpeaker === null ? '' : ` A new speaker shows as Speaker ${newSpeaker}.`
                }`}
              </Text>
            </View>

            {error ? (
              <View testID="people-error" accessibilityRole="alert" style={styles.errorRow}>
                <Text style={[styles.error, { color: colors.danger }]}>
                  {`Couldn't find the speakers again. ${error}.`}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Try again"
                  onPress={() => void run()}
                >
                  <Text style={{ color: colors.signalText, fontFamily: fonts.bold, fontSize: 16 }}>
                    Try again
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={running ? 'Finding speakers' : action}
              accessibilityState={{ disabled: running }}
              disabled={running}
              onPress={() => void run()}
              style={[styles.save, { backgroundColor: colors.signal, opacity: running ? 0.5 : 1 }]}
            >
              <Text style={[styles.saveText, { color: colors.signalInk }]}>
                {running ? 'Finding speakers…' : action}
              </Text>
            </Pressable>

            {onServer ? (
              <Text style={[styles.foot, { color: colors.inkMuted }]}>
                You'll see the new speakers after the next sync.
              </Text>
            ) : rec.serverId ? (
              <Text style={[styles.foot, { color: colors.inkMuted }]}>
                Already synced: your server gets the new speakers when it's done.
              </Text>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
  },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginTop: 10 },
  content: { padding: 20, gap: 14 },
  title: { fontFamily: fonts.bold, fontSize: 22 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: {
    flexBasis: '16%',
    flexGrow: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 14,
  },
  auto: { flexBasis: '34%' },
  note: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  lead: { fontFamily: fonts.bold },
  body: { fontFamily: fonts.regular, fontSize: 17, lineHeight: 24 },
  errorRow: { gap: 6 },
  error: { fontFamily: fonts.regular, fontSize: 16 },
  save: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontFamily: fonts.medium, fontSize: 18 },
  foot: { fontFamily: fonts.regular, fontSize: 16, textAlign: 'center' },
});
