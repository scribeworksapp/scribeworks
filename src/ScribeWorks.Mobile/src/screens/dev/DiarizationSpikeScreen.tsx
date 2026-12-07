// SCR-861 spike only (never merged): times on-device speaker diarization for Spike C. Not linked from the app; open
// scribeworks://dev/diarization. Models are picked once (copied to documents/speaker-models/), audio is decoded by the
// audio-decode module in 30 s chunks straight into a native sample buffer, then diarized off the JS thread. Two modes:
// whole file (one buffer), or 10-minute windows joined by speaker centroid (D21, D24; see speakerJoin.ts).
import * as Clipboard from 'expo-clipboard';
import { getDocumentAsync } from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  SampleBuffer,
  createExtractor,
  diarizeBuffer,
  getProcessMemory,
  release,
  speakerCentroids,
  type ProcessMemory,
  type SpeakerTurn,
} from 'react-native-sherpa-onnx/diarization';
import { audioDecodeNative } from '../../../modules/audio-decode';
import { useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';
import { foldTinyClusters, joinSpeakers, labelSpeakers, type LocalSpeaker } from './speakerJoin';

type ModelName = 'segmentation.onnx' | 'embedding.onnx';

function modelsDirectory(): Directory {
  const directory = new Directory(Paths.document, 'speaker-models');
  if (!directory.exists) directory.create({ intermediates: true });
  return directory;
}

function modelFile(name: ModelName): File {
  return new File(modelsDirectory(), name);
}

const mb = (bytes: number) => (bytes < 0 ? 'n/a' : `${(bytes / 1048576).toFixed(0)} MB`);
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

const SAMPLE_RATE = 16000;
const WINDOW_SECONDS = 600;

type Mode = 'whole' | 'windowed';

interface RunSettings {
  audio: { uri: string; name: string } | null;
  threads: number;
  mode: Mode;
  people: string;
}

interface RunContext {
  uri: string;
  threads: number;
  /** Known number of people, or undefined for auto. */
  people: number | undefined;
  setStatus: (status: string) => void;
  sample: () => Promise<ProcessMemory>;
}

interface GlobalTurn {
  start: number;
  end: number;
  /** Display label, e.g. S0 (or W2S1? for a window-local speaker that never got a centroid). */
  label: string;
}

const speechBySpeaker = (turns: SpeakerTurn[]) => {
  const perSpeaker = new Map<number, number>();
  for (const t of turns) {
    perSpeaker.set(t.speaker, (perSpeaker.get(t.speaker) ?? 0) + (t.end - t.start));
  }
  return perSpeaker;
};

const firstTurns = (turns: GlobalTurn[]) =>
  `first turns: ${turns
    .slice(0, 8)
    .map((t) => `[${t.start.toFixed(1)}-${t.end.toFixed(1)} ${t.label}]`)
    .join(' ')}`;

const diarizeOptions = (run: RunContext, numClusters: number | undefined, prefix: string) => ({
  segmentationModel: modelFile('segmentation.onnx').uri,
  embeddingModel: modelFile('embedding.onnx').uri,
  numClusters,
  numThreads: run.threads,
  onProgress: (done: number, total: number) => run.setStatus(`${prefix}chunk ${done}/${total}`),
});

// The original Spike C run: decode the whole recording into one buffer, diarize it in one go.
async function runWholeFile(run: RunContext): Promise<string[]> {
  const buffer = new SampleBuffer();
  try {
    run.setStatus('Decoding…');
    const t0 = Date.now();
    const native = audioDecodeNative();
    const id = await native.open(run.uri, 0);
    let samples = 0;
    try {
      for (;;) {
        const chunk = await native.read(id, 30_000);
        if (chunk === null) break;
        samples = await buffer.appendBase64(chunk.data);
        run.setStatus(`Decoding… ${secs((samples / SAMPLE_RATE) * 1000)} of audio`);
      }
    } finally {
      await native.close(id);
    }
    const decodeMs = Date.now() - t0;
    const audioSec = samples / SAMPLE_RATE;
    const afterDecode = await run.sample();

    run.setStatus('Diarizing…');
    const t1 = Date.now();
    const result = await diarizeBuffer(buffer, diarizeOptions(run, run.people, 'Diarizing… '));
    const diarizeMs = Date.now() - t1;
    const afterDiarize = await run.sample();

    run.setStatus('Centroids…');
    const t2 = Date.now();
    const extractor = await createExtractor(modelFile('embedding.onnx').uri, run.threads);
    let centroidCount = 0;
    try {
      const centroids = await speakerCentroids(extractor.handle, buffer, result.turns);
      centroidCount = centroids.size;
    } finally {
      await release(extractor.handle);
    }
    const centroidMs = Date.now() - t2;

    return [
      `audio: ${audioSec.toFixed(1)} s (${(audioSec / 60).toFixed(1)} min)`,
      `decode: ${secs(decodeMs)}`,
      `diarize: ${secs(diarizeMs)} (RTF ${(diarizeMs / 1000 / Math.max(audioSec, 1)).toFixed(3)})`,
      `centroids (${centroidCount} speakers, <=5 turns each): ${secs(centroidMs)}`,
      `turns: ${result.turns.length}, speakers: ${result.numSpeakers}`,
      `speech per speaker: ${[...speechBySpeaker(result.turns).entries()].map(([s, d]) => `S${s}=${d.toFixed(0)}s`).join(' ')}`,
      `memory after decode: ${mb(afterDecode.currentBytes)}, after diarize: ${mb(afterDiarize.currentBytes)}`,
      firstTurns(result.turns.map((t) => ({ ...t, label: `S${t.speaker}` }))),
    ];
  } finally {
    await buffer.release();
  }
}

// Decision D21/D24: decode and diarize 10-minute windows one at a time (a fresh native buffer per window, released once
// its centroids are computed), then join the window-local speakers by centroid and fold tiny clusters.
async function runWindowed(run: RunContext): Promise<string[]> {
  const windowSamples = WINDOW_SECONDS * SAMPLE_RATE;
  const locals: LocalSpeaker[] = [];
  const windowLines: string[] = [];
  const turns: (SpeakerTurn & { window: number })[] = [];
  let localTotal = 0;
  let noCentroid = 0;
  let offsetSamples = 0;
  let decodeMs = 0;
  let diarizeMs = 0;
  let centroidMs = 0;

  const extractor = await createExtractor(modelFile('embedding.onnx').uri, run.threads);
  const native = audioDecodeNative();
  try {
    const id = await native.open(run.uri, 0);
    try {
      for (let w = 0, ended = false; !ended; w += 1) {
        const buffer = new SampleBuffer();
        try {
          // The decoder hands out ~30 s chunks; the window is cut at the first chunk boundary at or after 600 s.
          const t0 = Date.now();
          let samples = 0;
          while (samples < windowSamples) {
            const chunk = await native.read(id, 30_000);
            if (chunk === null) {
              ended = true;
              break;
            }
            samples = await buffer.appendBase64(chunk.data);
            run.setStatus(`Window ${w + 1}: decoding… ${secs((samples / SAMPLE_RATE) * 1000)}`);
          }
          const wDecodeMs = Date.now() - t0;
          decodeMs += wDecodeMs;
          if (samples === 0) break;
          const startSec = offsetSamples / SAMPLE_RATE;
          const audioSec = samples / SAMPLE_RATE;

          const t1 = Date.now();
          // Window-local speakers are clustered by threshold; the People count applies to the join.
          const result = await diarizeBuffer(
            buffer,
            diarizeOptions(run, undefined, `Window ${w + 1}: diarizing… `),
          );
          const wDiarizeMs = Date.now() - t1;
          diarizeMs += wDiarizeMs;

          run.setStatus(`Window ${w + 1}: centroids…`);
          const t2 = Date.now();
          const centroids = await speakerCentroids(extractor.handle, buffer, result.turns, {
            maxTurnsPerSpeaker: 20,
            minTurnSeconds: 1,
          });
          const wCentroidMs = Date.now() - t2;
          centroidMs += wCentroidMs;
          const memory = await run.sample();

          const speech = speechBySpeaker(result.turns);
          localTotal += speech.size;
          for (const [speaker, seconds] of speech) {
            const centroid = centroids.get(speaker);
            if (centroid) locals.push({ window: w, speaker, centroid, speechSeconds: seconds });
            else noCentroid += 1;
          }
          for (const t of result.turns) {
            turns.push({ ...t, start: t.start + startSec, end: t.end + startSec, window: w });
          }
          windowLines.push(
            `  W${w} ${startSec.toFixed(0)}-${(startSec + audioSec).toFixed(0)} s: decode ${secs(wDecodeMs)}, diarize ${secs(wDiarizeMs)} (RTF ${(wDiarizeMs / 1000 / Math.max(audioSec, 1)).toFixed(3)}), centroids ${secs(wCentroidMs)}, local speakers ${speech.size} (${centroids.size} with centroid), memory ${mb(memory.currentBytes)}`,
          );
          offsetSamples += samples;
        } finally {
          await buffer.release();
        }
      }
    } finally {
      await native.close(id);
    }
  } finally {
    await release(extractor.handle);
  }

  run.setStatus('Joining…');
  const t3 = Date.now();
  const joined = joinSpeakers(locals, { threshold: 0.5, numClusters: run.people });
  const joinMs = Date.now() - t3;
  const t4 = Date.now();
  const folded = foldTinyClusters(joined, locals, { minShare: 0.02, minSeconds: 10 });
  const foldMs = Date.now() - t4;
  const labels = labelSpeakers(folded, locals);
  const labelOf = new Map(locals.map((l, i) => [`${l.window}:${l.speaker}`, labels[i] ?? -1]));
  const globalTurns: GlobalTurn[] = turns.map((t) => {
    const label = labelOf.get(`${t.window}:${t.speaker}`);
    return { ...t, label: label === undefined ? `W${t.window}S${t.speaker}?` : `S${label}` };
  });
  const finalSpeech = new Map<string, number>();
  for (const t of globalTurns) {
    finalSpeech.set(t.label, (finalSpeech.get(t.label) ?? 0) + (t.end - t.start));
  }
  const audioSec = offsetSamples / SAMPLE_RATE;

  return [
    `audio: ${audioSec.toFixed(1)} s (${(audioSec / 60).toFixed(1)} min)`,
    `windows: ${windowLines.length} x ${WINDOW_SECONDS} s`,
    ...windowLines,
    `decode total: ${secs(decodeMs)}`,
    `diarize total: ${secs(diarizeMs)} (RTF ${(diarizeMs / 1000 / Math.max(audioSec, 1)).toFixed(3)})`,
    `centroids total (<=20 turns >=1 s each): ${secs(centroidMs)}`,
    `join (average linkage, cosine >= 0.5${run.people ? `, down to ${run.people}` : ''}): ${joinMs} ms, fold (<2 % or <10 s): ${foldMs} ms`,
    `local clusters total: ${localTotal} (${locals.length} with centroid, ${noCentroid} without)`,
    `clusters after join: ${joined.length}, after fold: ${folded.length}`,
    `turns: ${globalTurns.length}`,
    `speech per speaker: ${[...finalSpeech.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([s, d]) => `${s}=${d.toFixed(0)}s`)
      .join(' ')}`,
    firstTurns(globalTurns),
  ];
}

export function DiarizationSpikeScreen() {
  const { colors } = useTheme();
  const [haveModels, setHaveModels] = useState({ seg: false, emb: false });
  const [audio, setAudio] = useState<{ uri: string; name: string } | null>(null);
  const [threads, setThreads] = useState(2);
  const [mode, setMode] = useState<Mode>('windowed');
  const [people, setPeople] = useState('');
  const [status, setStatus] = useState('Idle');
  const [report, setReport] = useState('');
  const [running, setRunning] = useState(false);
  const peak = useRef<ProcessMemory | null>(null);

  const refreshModels = useCallback(() => {
    setHaveModels({
      seg: modelFile('segmentation.onnx').exists,
      emb: modelFile('embedding.onnx').exists,
    });
  }, []);
  useEffect(refreshModels, [refreshModels]);

  const pickModel = async (name: ModelName) => {
    const result = await getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;
    const target = modelFile(name);
    if (target.exists) target.delete();
    await new File(asset.uri).copy(target);
    refreshModels();
  };

  const pickAudio = async () => {
    const result = await getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    const asset = result.canceled ? null : result.assets[0];
    if (asset) setAudio({ uri: asset.uri, name: asset.name });
  };

  // Scripted runs (emulator / adb): scribeworks://dev/diarization?audio=set10.wav&mode=windowed&threads=4&people=&run=1
  // reads documents/audio/<audio>, which adb puts there with `run-as` (debug builds). The report also goes to logcat.
  const params = useLocalSearchParams<{
    audio?: string;
    mode?: string;
    threads?: string;
    people?: string;
    run?: string;
    nonce?: string;
  }>();
  useEffect(() => {
    if (params.run !== '1' || !params.audio || running) return;
    const file = new File(Paths.document, 'audio', params.audio);
    const settings: RunSettings = {
      audio: { uri: file.uri, name: params.audio },
      threads: Number.parseInt(params.threads ?? '', 10) || 4,
      mode: params.mode === 'whole' ? 'whole' : 'windowed',
      people: params.people ?? '',
    };
    setAudio(settings.audio);
    setThreads(settings.threads);
    setMode(settings.mode);
    setPeople(settings.people);
    void run(settings);
    // Run once per deep link; nonce makes a repeated link with the same settings fire again.
  }, [params.run, params.audio, params.mode, params.threads, params.people, params.nonce]);

  const run = async (override?: RunSettings) => {
    const settings = override ?? { audio, threads, mode, people };
    const { audio: runAudio, threads: runThreads, mode: runMode, people: runPeople } = settings;
    if (!runAudio) return;
    setRunning(true);
    setReport('');
    const sample = async () => {
      const m = await getProcessMemory();
      const p = peak.current;
      peak.current = {
        currentBytes: Math.max(p?.currentBytes ?? 0, m.currentBytes),
        peakBytes: Math.max(p?.peakBytes ?? 0, m.peakBytes),
        nativeHeapBytes: Math.max(p?.nativeHeapBytes ?? -1, m.nativeHeapBytes),
      };
      return m;
    };
    peak.current = null;
    const before = await sample();
    const timer = setInterval(() => void sample(), 250);
    const parsedPeople = Number.parseInt(runPeople, 10);
    const context: RunContext = {
      uri: runAudio.uri,
      threads: runThreads,
      people: parsedPeople > 0 ? parsedPeople : undefined,
      setStatus,
      sample,
    };
    const lines: string[] = [
      `SCR-861 spike: on-device diarization`,
      `platform: ${Platform.OS} ${String(Platform.Version)}, threads: ${runThreads}`,
      `file: ${runAudio.name}`,
      `mode: ${runMode === 'windowed' ? 'windows 10 min + join' : 'whole file'}, people: ${context.people ?? 'auto'}`,
    ];
    try {
      lines.push(
        ...(runMode === 'windowed' ? await runWindowed(context) : await runWholeFile(context)),
      );
      const end = await sample();
      // Read through a cast: TS narrows the ref to null after `peak.current = null`, but sample() has set it since.
      const p = peak.current as ProcessMemory | null;
      lines.push(
        `memory before: ${mb(before.currentBytes)}, end: ${mb(end.currentBytes)}`,
        `memory sampled max (250 ms): ${mb(p?.currentBytes ?? -1)}, process peak (${Platform.OS === 'android' ? 'VmHWM' : 'resident_size_max'}): ${mb(p?.peakBytes ?? -1)}, native heap max: ${mb(p?.nativeHeapBytes ?? -1)}`,
      );
      setStatus('Done');
    } catch (error) {
      lines.push(`FAILED: ${error instanceof Error ? error.message : String(error)}`);
      setStatus('Failed');
    } finally {
      clearInterval(timer);
      setReport(lines.join('\n'));
      console.log(`SCR861_REPORT_BEGIN\n${lines.join('\n')}\nSCR861_REPORT_END`);
      setRunning(false);
    }
  };

  const button = (label: string, onPress: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, { borderColor: colors.edge, opacity: disabled ? 0.4 : 1 }]}
    >
      <Text style={{ color: colors.ink }}>{label}</Text>
    </Pressable>
  );

  return (
    <ScrollView
      testID={screenTestIds.devDiarization}
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
    >
      <Text style={[styles.title, { color: colors.ink }]}>Diarization spike (SCR-861)</Text>
      <Text style={{ color: colors.inkMuted }}>
        segmentation.onnx: {haveModels.seg ? 'ready' : 'missing'} · embedding.onnx:{' '}
        {haveModels.emb ? 'ready' : 'missing'}
      </Text>
      <View style={styles.row}>
        {button('Pick segmentation.onnx', () => void pickModel('segmentation.onnx'), running)}
        {button('Pick embedding.onnx', () => void pickModel('embedding.onnx'), running)}
      </View>
      <Text style={{ color: colors.inkMuted }}>Audio: {audio?.name ?? 'none'}</Text>
      <View style={styles.row}>
        {button('Pick audio', () => void pickAudio(), running)}
        {[1, 2, 4].map((n) => (
          <Pressable
            key={n}
            onPress={() => setThreads(n)}
            style={[styles.button, { borderColor: n === threads ? colors.signal : colors.edge }]}
          >
            <Text style={{ color: colors.ink }}>{n} thr</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.row}>
        {(
          [
            ['windowed', 'Windows 10 min + join'],
            ['whole', 'Whole file'],
          ] as const
        ).map(([value, label]) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            disabled={running}
            onPress={() => setMode(value)}
            style={[styles.button, { borderColor: value === mode ? colors.signal : colors.edge }]}
          >
            <Text style={{ color: colors.ink }}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.row}>
        <Text style={{ color: colors.inkMuted }}>People</Text>
        <TextInput
          value={people}
          onChangeText={setPeople}
          editable={!running}
          keyboardType="number-pad"
          placeholder="Auto"
          placeholderTextColor={colors.inkMuted}
          style={[styles.input, { color: colors.ink, borderColor: colors.edge }]}
        />
      </View>
      {button('Run', () => void run(), running || !audio || !haveModels.seg || !haveModels.emb)}
      <Text style={{ color: colors.ink }}>{status}</Text>
      {report !== '' && (
        <>
          <Text selectable style={[styles.report, { color: colors.ink, borderColor: colors.edge }]}>
            {report}
          </Text>
          <View style={styles.row}>
            {button('Copy', () => void Clipboard.setStringAsync(report))}
            {button('Share', () => void Share.share({ message: report }))}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  title: { fontSize: 18, fontWeight: '600' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    minWidth: 80,
  },
  report: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
    borderWidth: 1,
    padding: 8,
  },
});
