import { useRouter } from 'expo-router';
import { useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useServices } from '../../services/ServicesProvider';
import { createExpoMicPorts, micRecordingOptions } from '../../sources/mic/expoMicPorts';
import { createMicSource, MicPermissionError } from '../../sources/mic/micSource';
import { useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';
import { formatElapsed, meterLevel } from './formatElapsed';

type Phase = 'idle' | 'recording' | 'saving';
type Problem = { kind: 'permission'; canAskAgain: boolean } | { kind: 'error'; message: string };

const BARS = 32;

// P3: record with the phone's microphone. A level meter and the elapsed time while recording; transcribing starts on
// Stop (D11).
export function RecordScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { repo, pipeline } = useServices();
  const recorder = useAudioRecorder(micRecordingOptions);
  const state = useAudioRecorderState(recorder, 100);
  const source = useMemo(
    () => createMicSource(createExpoMicPorts(recorder), { repo, pipeline }),
    [recorder, repo, pipeline],
  );
  const [phase, setPhase] = useState<Phase>('idle');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [levels, setLevels] = useState<number[]>([]);

  useEffect(() => {
    if (phase !== 'recording') return;
    setLevels((prev) => [...prev, meterLevel(state.metering)].slice(-BARS));
  }, [phase, state.metering, state.durationMillis]);

  const start = async () => {
    setProblem(null);
    setLevels([]);
    try {
      await source.start();
      setPhase('recording');
    } catch (error) {
      setProblem(
        error instanceof MicPermissionError
          ? { kind: 'permission', canAskAgain: error.canAskAgain }
          : { kind: 'error', message: `Recording could not start. ${messageOf(error)}` },
      );
    }
  };

  const stop = async () => {
    setPhase('saving');
    try {
      await source.stop();
      router.back();
    } catch (error) {
      setProblem({
        kind: 'error',
        message: `Recording could not be saved. The audio so far is kept on this phone. ${messageOf(error)}`,
      });
      setPhase('recording');
    }
  };

  const discard = () =>
    Alert.alert('Discard this recording?', 'The audio will be deleted from this phone.', [
      { text: 'Keep recording', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          void source
            .discard()
            .then(() => router.back())
            .catch((error: unknown) =>
              setProblem({
                kind: 'error',
                message: `The recording could not be discarded. ${messageOf(error)}`,
              }),
            );
        },
      },
    ]);

  const recording = phase !== 'idle';

  return (
    <View style={[styles.root, { backgroundColor: colors.ground }]} testID={screenTestIds.record}>
      <Text style={[styles.status, { color: recording ? colors.signalText : colors.inkMuted }]}>
        {recording ? '● RECORDING' : 'READY'}
      </Text>
      <Text style={[styles.clock, { color: colors.ink }]}>
        {formatElapsed(recording ? state.durationMillis : 0)}
      </Text>
      <View style={styles.meter} testID="record-meter">
        {levels.map((level, i) => (
          <View
            key={i}
            style={[styles.bar, { height: 6 + level * 90, backgroundColor: colors.signal }]}
          />
        ))}
      </View>

      {problem?.kind === 'permission' && (
        <View style={styles.problem} testID="record-permission-denied">
          <Text style={[styles.problemText, { color: colors.ink }]}>
            ScribeWorks needs the microphone to record. Nothing is recorded or sent until you tap
            Record.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void Linking.openSettings()}
            style={[styles.link, { borderColor: colors.edgeStrong }]}
          >
            <Text style={{ color: colors.signalText }}>Open settings</Text>
          </Pressable>
        </View>
      )}
      {problem?.kind === 'error' && (
        <Text accessibilityRole="alert" style={[styles.problemText, { color: colors.danger }]}>
          {problem.message}
        </Text>
      )}

      <Text style={[styles.note, { color: colors.inkMuted }]}>
        Phone microphone. Saved on the phone as you go. Transcribing starts when you stop.
      </Text>

      <View style={styles.controls}>
        {recording ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Discard"
            disabled={phase === 'saving'}
            onPress={discard}
            style={[styles.side, { borderColor: colors.edgeStrong, borderWidth: 1 }]}
          >
            <Text style={{ color: colors.inkMuted }}>Discard</Text>
          </Pressable>
        ) : (
          <View style={styles.side} />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={recording ? 'Stop' : 'Record'}
          disabled={phase === 'saving'}
          onPress={() => void (recording ? stop() : start())}
          style={[styles.main, { backgroundColor: colors.signal }]}
        >
          <View
            style={
              recording
                ? [styles.stopGlyph, { backgroundColor: colors.signalInk }]
                : [styles.recordGlyph, { backgroundColor: colors.signalInk }]
            }
          />
        </Pressable>
        <View style={styles.side} />
      </View>
    </View>
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', padding: 24, paddingTop: 32 },
  status: { fontSize: 14, fontWeight: '700', letterSpacing: 1.5 },
  clock: { fontSize: 72, fontWeight: '300', marginTop: 24 },
  meter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    alignSelf: 'stretch',
  },
  bar: { width: 4, borderRadius: 2 },
  problem: { alignItems: 'center', gap: 12, marginBottom: 12 },
  problemText: { fontSize: 15, textAlign: 'center', marginBottom: 12 },
  link: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10 },
  note: { fontSize: 14, textAlign: 'center', marginBottom: 24 },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    alignSelf: 'stretch',
  },
  side: { width: 76, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  main: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  stopGlyph: { width: 24, height: 24, borderRadius: 5 },
  recordGlyph: { width: 26, height: 26, borderRadius: 13 },
});
