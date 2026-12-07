// SCR-861 spike only (never merged): times on-device speaker diarization for Spike C. Not linked from the app; open
// scribeworks://dev/diarization. Models are picked once (copied to documents/speaker-models/), audio is decoded by the
// audio-decode module in 30 s chunks straight into a native sample buffer, then diarized off the JS thread.
import * as Clipboard from 'expo-clipboard';
import { getDocumentAsync } from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import {
  SampleBuffer,
  createExtractor,
  diarizeBuffer,
  getProcessMemory,
  release,
  speakerCentroids,
  type ProcessMemory,
} from 'react-native-sherpa-onnx/diarization';
import { audioDecodeNative } from '../../../modules/audio-decode';
import { useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';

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

export function DiarizationSpikeScreen() {
  const { colors } = useTheme();
  const [haveModels, setHaveModels] = useState({ seg: false, emb: false });
  const [audio, setAudio] = useState<{ uri: string; name: string } | null>(null);
  const [threads, setThreads] = useState(2);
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

  const run = async () => {
    if (!audio) return;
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
    const buffer = new SampleBuffer();
    const lines: string[] = [];
    try {
      setStatus('Decoding…');
      const t0 = Date.now();
      const native = audioDecodeNative();
      const id = await native.open(audio.uri, 0);
      let samples = 0;
      try {
        for (;;) {
          const chunk = await native.read(id, 30_000);
          if (chunk === null) break;
          samples = await buffer.appendBase64(chunk.data);
          setStatus(`Decoding… ${secs((samples / 16000) * 1000)} of audio`);
        }
      } finally {
        await native.close(id);
      }
      const decodeMs = Date.now() - t0;
      const audioSec = samples / 16000;
      const afterDecode = await sample();

      setStatus('Diarizing…');
      const t1 = Date.now();
      const result = await diarizeBuffer(buffer, {
        segmentationModel: modelFile('segmentation.onnx').uri,
        embeddingModel: modelFile('embedding.onnx').uri,
        numThreads: threads,
        onProgress: (done, total) => setStatus(`Diarizing… chunk ${done}/${total}`),
      });
      const diarizeMs = Date.now() - t1;
      const afterDiarize = await sample();

      setStatus('Centroids…');
      const t2 = Date.now();
      const extractor = await createExtractor(modelFile('embedding.onnx').uri, threads);
      let centroidCount = 0;
      try {
        const centroids = await speakerCentroids(extractor.handle, buffer, result.turns);
        centroidCount = centroids.size;
      } finally {
        await release(extractor.handle);
      }
      const centroidMs = Date.now() - t2;
      const end = await sample();

      const perSpeaker = new Map<number, number>();
      for (const t of result.turns) {
        perSpeaker.set(t.speaker, (perSpeaker.get(t.speaker) ?? 0) + (t.end - t.start));
      }
      // Read through a cast: TS narrows the ref to null after `peak.current = null`, but sample() has set it since.
      const p = peak.current as ProcessMemory | null;
      lines.push(
        `SCR-861 spike: on-device diarization`,
        `platform: ${Platform.OS} ${String(Platform.Version)}, threads: ${threads}`,
        `file: ${audio.name}`,
        `audio: ${audioSec.toFixed(1)} s (${(audioSec / 60).toFixed(1)} min)`,
        `decode: ${secs(decodeMs)}`,
        `diarize: ${secs(diarizeMs)} (RTF ${(diarizeMs / 1000 / Math.max(audioSec, 1)).toFixed(3)})`,
        `centroids (${centroidCount} speakers, <=5 turns each): ${secs(centroidMs)}`,
        `turns: ${result.turns.length}, speakers: ${result.numSpeakers}`,
        `speech per speaker: ${[...perSpeaker.entries()].map(([s, d]) => `S${s}=${d.toFixed(0)}s`).join(' ')}`,
        `memory before: ${mb(before.currentBytes)}, after decode: ${mb(afterDecode.currentBytes)}, after diarize: ${mb(afterDiarize.currentBytes)}, end: ${mb(end.currentBytes)}`,
        `memory sampled max (250 ms): ${mb(p?.currentBytes ?? -1)}, process peak (${Platform.OS === 'android' ? 'VmHWM' : 'resident_size_max'}): ${mb(p?.peakBytes ?? -1)}, native heap max: ${mb(p?.nativeHeapBytes ?? -1)}`,
        `first turns: ${result.turns
          .slice(0, 8)
          .map((t) => `[${t.start.toFixed(1)}-${t.end.toFixed(1)} S${t.speaker}]`)
          .join(' ')}`,
      );
      setStatus('Done');
    } catch (error) {
      lines.push(`FAILED: ${error instanceof Error ? error.message : String(error)}`);
      setStatus('Failed');
    } finally {
      clearInterval(timer);
      await buffer.release();
      setReport(lines.join('\n'));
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
  report: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
    borderWidth: 1,
    padding: 8,
  },
});
