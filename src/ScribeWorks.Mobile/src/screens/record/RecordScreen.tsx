import { useRouter } from 'expo-router';
import { useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useServices } from '../../services/ServicesProvider';
import { createExpoMicPorts, micRecordingOptions } from '../../sources/mic/expoMicPorts';
import { createMicSource, MicPermissionError } from '../../sources/mic/micSource';
import { fonts, Icon, useTheme, type IconName } from '../../theme';
import { screenTestIds } from '../screenTestIds';
import { formatElapsed, meterLevel } from './formatElapsed';

type Phase = 'idle' | 'recording' | 'paused' | 'saving';
type Problem = { kind: 'permission'; canAskAgain: boolean } | { kind: 'error'; message: string };

const BARS = 40;
const TICK_MS = 250;

// P3: record with the phone's microphone. A level meter and the elapsed time while recording; transcribing starts on
// Stop (D11). The status and the clock are the screen's own: the status flips on the tap, and the clock counts from the
// injected `now` on a timer, because the recorder's polled state arrives late and only when its duration moves.
export function RecordScreen({ now = Date.now }: { now?: () => number }) {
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
  const [elapsedMs, setElapsedMs] = useState(0);
  const [title, setTitle] = useState('');
  const [titleOpen, setTitleOpen] = useState(false);
  // startedAt is when counting began, shifted forward by every pause so the clock skips paused time.
  const clock = useRef({ startedAt: 0, pausedAt: 0 });

  useEffect(() => {
    if (phase !== 'recording') return;
    setLevels((prev) => [...prev, meterLevel(state.metering)].slice(-BARS));
  }, [phase, state.metering, state.durationMillis]);

  useEffect(() => {
    if (phase !== 'recording') return;
    const id = setInterval(() => setElapsedMs(now() - clock.current.startedAt), TICK_MS);
    return () => clearInterval(id);
  }, [phase, now]);

  const start = async () => {
    setProblem(null);
    setLevels([]);
    setElapsedMs(0);
    clock.current = { startedAt: now(), pausedAt: 0 };
    setPhase('recording');
    try {
      await source.start();
    } catch (error) {
      setPhase('idle');
      setProblem(
        error instanceof MicPermissionError
          ? { kind: 'permission', canAskAgain: error.canAskAgain }
          : { kind: 'error', message: `Recording could not start. ${messageOf(error)}` },
      );
    }
  };

  const pause = async () => {
    try {
      await source.pause();
      clock.current.pausedAt = now();
      setElapsedMs(clock.current.pausedAt - clock.current.startedAt);
      setPhase('paused');
    } catch (error) {
      setProblem({ kind: 'error', message: `Recording could not pause. ${messageOf(error)}` });
    }
  };

  const resume = async () => {
    try {
      await source.resume();
      clock.current.startedAt += now() - clock.current.pausedAt;
      setPhase('recording');
    } catch (error) {
      setProblem({ kind: 'error', message: `Recording could not resume. ${messageOf(error)}` });
    }
  };

  const stop = async () => {
    const before = phase;
    setPhase('saving');
    try {
      await source.stop({ title });
      router.back();
    } catch (error) {
      setProblem({
        kind: 'error',
        message: `Recording could not be saved. The audio so far is kept on this phone. ${messageOf(error)}`,
      });
      setPhase(before);
    }
  };

  const recording = phase !== 'idle';
  const live = phase === 'recording';
  const shownMs = recording ? elapsedMs : 0;
  const pending = Math.max(0, BARS - levels.length);

  return (
    <View style={[styles.root, { backgroundColor: colors.ground }]} testID={screenTestIds.record}>
      <View style={styles.statusRow}>
        {recording && (
          <View
            style={[styles.dot, { backgroundColor: live ? colors.signalText : colors.inkMuted }]}
          />
        )}
        <Text
          style={[
            styles.status,
            { color: recording && live ? colors.signalText : colors.inkMuted },
          ]}
        >
          {phase === 'paused' ? 'PAUSED' : recording ? 'RECORDING' : 'READY'}
        </Text>
      </View>
      <Text style={[styles.clock, { color: colors.ink }]}>{formatElapsed(shownMs)}</Text>
      <View style={styles.meter} testID="record-meter">
        {levels.map((level, i) => (
          <View
            key={i}
            style={[styles.bar, { height: 6 + level * 90, backgroundColor: colors.signal }]}
          />
        ))}
        {Array.from({ length: pending }, (_, i) => (
          <View key={`p${i}`} style={[styles.pendingDot, { backgroundColor: colors.edgeStrong }]} />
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
            <Text style={{ color: colors.signalText, fontFamily: fonts.medium }}>
              Open settings
            </Text>
          </Pressable>
        </View>
      )}
      {problem?.kind === 'error' && (
        <Text accessibilityRole="alert" style={[styles.problemText, { color: colors.danger }]}>
          {problem.message}
        </Text>
      )}

      <View style={[styles.chip, { borderColor: colors.edgeStrong }]}>
        <Icon name="mic" color={colors.inkMuted} size={20} />
        <Text style={[styles.chipText, { color: colors.inkMuted }]}>Phone microphone</Text>
      </View>
      <Text style={[styles.note, { color: colors.inkMuted }]}>
        Saved on the phone as you go, so a crash or a call never loses it.
      </Text>
      <Text style={[styles.note, styles.noteLast, { color: colors.inkMuted }]}>
        Transcribing starts when you stop.
      </Text>

      {titleOpen && recording && (
        <TextInput
          accessibilityLabel="Recording title"
          autoFocus
          value={title}
          onChangeText={setTitle}
          placeholder="Name this recording"
          placeholderTextColor={colors.inkMuted}
          style={[styles.titleInput, { color: colors.ink, borderColor: colors.edgeStrong }]}
        />
      )}

      <View style={styles.controls}>
        <Control
          label={phase === 'paused' ? 'Resume' : 'Pause'}
          icon={phase === 'paused' ? 'play' : 'pause'}
          visible={recording}
          disabled={phase === 'saving'}
          onPress={() => void (phase === 'paused' ? resume() : pause())}
        />
        <View style={styles.mainColumn}>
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
          {recording && <Text style={[styles.label, { color: colors.inkMuted }]}>Stop</Text>}
        </View>
        <Control
          label="Title"
          icon="title"
          visible={recording}
          disabled={phase === 'saving'}
          onPress={() => setTitleOpen((open) => !open)}
        />
      </View>
    </View>
  );
}

function Control({
  label,
  icon,
  visible,
  disabled,
  onPress,
}: {
  label: string;
  icon: IconName;
  visible: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  if (!visible) return <View style={styles.sideColumn} />;
  return (
    <View style={styles.sideColumn}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={disabled}
        onPress={onPress}
        style={[styles.side, { borderColor: colors.edgeStrong }]}
      >
        <Icon name={icon} color={colors.inkMuted} size={26} />
      </Pressable>
      <Text style={[styles.label, { color: colors.inkMuted }]}>{label}</Text>
    </View>
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 24 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  status: { fontSize: 15, fontFamily: fonts.bold, letterSpacing: 1.8 },
  clock: { fontSize: 88, fontFamily: fonts.regular, marginTop: 24 },
  meter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 4,
    alignSelf: 'stretch',
  },
  bar: { width: 4, borderRadius: 2 },
  pendingDot: { width: 4, height: 4, borderRadius: 2 },
  problem: { alignItems: 'center', gap: 12, marginBottom: 12 },
  problemText: { fontSize: 15, fontFamily: fonts.regular, textAlign: 'center', marginBottom: 12 },
  link: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginBottom: 14,
  },
  chipText: { fontSize: 16, fontFamily: fonts.regular },
  note: { fontSize: 15, fontFamily: fonts.regular, textAlign: 'center', lineHeight: 22 },
  noteLast: { marginBottom: 24 },
  titleInput: {
    alignSelf: 'stretch',
    borderWidth: 1,
    borderRadius: 14,
    height: 48,
    paddingHorizontal: 14,
    fontSize: 16,
    fontFamily: fonts.regular,
    marginBottom: 16,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    alignSelf: 'stretch',
  },
  sideColumn: { width: 76, alignItems: 'center', gap: 8, paddingTop: 12 },
  mainColumn: { alignItems: 'center', gap: 8 },
  side: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 14, fontFamily: fonts.regular },
  main: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  stopGlyph: { width: 24, height: 24, borderRadius: 5 },
  recordGlyph: { width: 26, height: 26, borderRadius: 13 },
});
