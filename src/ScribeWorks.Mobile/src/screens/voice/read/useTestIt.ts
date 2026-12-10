import { useCallback, useState } from 'react';
import type { MicSource } from '../../../core/recorder/MicSource';
import type { VoiceProfileApi } from '../../../core/voice/VoiceProfileApi';
import type { VoiceTestResult } from '../../../core/voice/types';
import type { ChunkRecorder } from './chunkRecorder';
import { busyProblem, deniedProblem, testProblem, type Problem } from './problems';
import { useClip } from './useClip';

export const TEST_CLIP_MS = 10_000;
// V2 accepts audio/m4a.
export const CLIP_MIME = 'audio/m4a';

export interface UseTestIt {
  phase: 'idle' | 'recording' | 'sending';
  level: number;
  result: VoiceTestResult | null;
  problem: Problem | null;
  // Starts a clip, or stops the one running and sends it.
  toggle(): Promise<void>;
  // Stops and deletes any clip; for the close button.
  close(): Promise<void>;
}

// Test it: a short clip, sent to be scored against the profile. The clip's temp file is deleted whatever happens.
export function useTestIt(
  api: Pick<VoiceProfileApi, 'test'>,
  recorder: ChunkRecorder,
  mic: MicSource,
): UseTestIt {
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<VoiceTestResult | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);

  const send = useCallback(
    async (uri: string) => {
      setSending(true);
      try {
        setResult(await api.test(uri, CLIP_MIME));
        setProblem(null);
      } catch (e) {
        setResult(null);
        setProblem(testProblem(e));
      } finally {
        recorder.deleteFile(uri);
        setSending(false);
      }
    },
    [api, recorder],
  );

  const clip = useClip({
    recorder,
    mic,
    limitMs: TEST_CLIP_MS,
    onLimit: (uri) => void send(uri),
    onInterrupted: () => setProblem(busyProblem),
  });

  const toggle = useCallback(async () => {
    if (clip.recording) {
      const uri = await clip.stop();
      if (uri) await send(uri);
      return;
    }
    setResult(null);
    const outcome = await clip.start();
    setProblem(outcome === 'busy' ? busyProblem : outcome === 'denied' ? deniedProblem : null);
  }, [clip, send]);

  return {
    phase: sending ? 'sending' : clip.recording ? 'recording' : 'idle',
    level: clip.level,
    result,
    problem,
    toggle,
    close: clip.discard,
  };
}
