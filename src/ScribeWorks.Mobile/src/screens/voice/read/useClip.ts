import { useCallback, useEffect, useRef, useState } from 'react';
import type { MicSource } from '../../../core/recorder/MicSource';
import type { ChunkRecorder } from './chunkRecorder';

export type ClipStart = 'started' | 'busy' | 'denied';

export interface UseClipOptions {
  recorder: ChunkRecorder;
  // The app's one native recorder. A clip never starts while it runs, and is dropped if it starts mid-clip.
  mic: MicSource;
  limitMs: number;
  // The clip reached limitMs; it is already stopped, and uri is its temp file, which the caller must delete.
  onLimit(uri: string): void;
  // A recording started mid-clip; the clip is already discarded.
  onInterrupted(): void;
}

export interface UseClip {
  recording: boolean;
  // 0 to 1.
  level: number;
  start(): Promise<ClipStart>;
  // Stops and gives the temp file's uri, or null when no clip was running.
  stop(): Promise<string | null>;
  // Stops and deletes the file.
  discard(): Promise<void>;
}

const tickMs = 150;

// One clip at a time through the expo-audio recorder, never while the app's main recorder holds the mic.
export function useClip({
  recorder,
  mic,
  limitMs,
  onLimit,
  onInterrupted,
}: UseClipOptions): UseClip {
  const [recording, setRecording] = useState(false);
  const [level, setLevel] = useState(0);
  const live = useRef(false);
  const latest = useRef({ recorder, onLimit, onInterrupted });
  useEffect(() => {
    latest.current = { recorder, onLimit, onInterrupted };
  });

  const discard = useCallback(async () => {
    live.current = false;
    setRecording(false);
    setLevel(0);
    await latest.current.recorder.discard();
  }, []);

  const stop = useCallback(async () => {
    if (!live.current) return null;
    live.current = false;
    setRecording(false);
    setLevel(0);
    return latest.current.recorder.stop();
  }, []);

  const start = useCallback(async (): Promise<ClipStart> => {
    if (mic.status().phase !== 'idle') return 'busy';
    const { granted } = await recorder.permission();
    if (!granted) return 'denied';
    await recorder.start();
    live.current = true;
    // A recording may have started while the mic was being asked for.
    if (mic.status().phase !== 'idle') {
      await discard();
      return 'busy';
    }
    setRecording(true);
    return 'started';
  }, [mic, recorder, discard]);

  useEffect(
    () =>
      mic.subscribe((status) => {
        if (status.phase === 'idle' || !live.current) return;
        void discard().then(() => latest.current.onInterrupted());
      }),
    [mic, discard],
  );

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => {
      const r = latest.current.recorder;
      setLevel(r.level());
      if (r.elapsedMs() < limitMs) return;
      void stop().then((uri) => {
        if (uri) latest.current.onLimit(uri);
      });
    }, tickMs);
    return () => clearInterval(timer);
  }, [recording, limitMs, stop]);

  useEffect(
    () => () => {
      live.current = false;
      void latest.current.recorder.discard();
    },
    [],
  );

  return { recording, level, start, stop, discard };
}
