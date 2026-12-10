import { useCallback, useState } from 'react';
import type { MicSource } from '../../../core/recorder/MicSource';
import type { VoiceProfileApi } from '../../../core/voice/VoiceProfileApi';
import type { ChunkResult, VoiceProfilePage } from '../../../core/voice/types';
import type { ChunkRecorder } from './chunkRecorder';
import {
  busyProblem,
  chunkProblem,
  createProblem,
  deniedProblem,
  notEnoughSpeech,
  type Problem,
} from './problems';
import { useClip } from './useClip';
import { CLIP_MIME } from './useTestIt';

export const PART_COUNT = 3;
// A part moves on by itself after about 10 s of speech.
export const PART_MS = 12_000;

export interface UseEnrolment {
  step: number;
  phase: 'ready' | 'recording' | 'sending' | 'creating' | 'retryCreate' | 'done';
  level: number;
  // The last part's result, for the bar.
  progress: ChunkResult | null;
  // A part the server didn't keep: its title and the server's own reason words.
  notice: { title: string; reason: string | null } | null;
  problem: Problem | null;
  // The made profile, once done.
  page: VoiceProfilePage | null;
  // Starts the current part, or drops the one running so it can be read again.
  toggle(): Promise<void>;
  // Makes the profile again after a connection failure.
  retryCreate(): Promise<void>;
  // Stops and deletes any part in progress.
  close(): Promise<void>;
}

interface Deps {
  api: Pick<VoiceProfileApi, 'chunk' | 'create'>;
  syncVoicePrint: () => Promise<void>;
  recorder: ChunkRecorder;
  mic: MicSource;
  consentId: string;
}

// P3: three passages, each recorded, sent and checked; after part 3 the profile is always made.
export function useEnrolment({
  api,
  syncVoicePrint,
  recorder,
  mic,
  consentId,
}: Deps): UseEnrolment {
  const [step, setStep] = useState(1);
  const [working, setWorking] = useState<'sending' | 'creating' | null>(null);
  const [made, setMade] = useState<VoiceProfilePage | null>(null);
  const [progress, setProgress] = useState<ChunkResult | null>(null);
  const [notice, setNotice] = useState<UseEnrolment['notice']>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [createFailed, setCreateFailed] = useState(false);

  const make = useCallback(async () => {
    setWorking('creating');
    setCreateFailed(false);
    try {
      const page = await api.create(consentId);
      await syncVoicePrint();
      setProblem(null);
      setMade(page);
    } catch (e) {
      setProblem(createProblem(e, PART_COUNT));
      if (notEnoughSpeech(e)) setStep(PART_COUNT);
      else setCreateFailed(true);
    } finally {
      setWorking(null);
    }
  }, [api, consentId, syncVoicePrint]);

  const send = useCallback(
    async (uri: string) => {
      const part = step;
      setWorking('sending');
      setNotice(null);
      let result: ChunkResult | null = null;
      try {
        result = await api.chunk(consentId, part, uri, CLIP_MIME);
        setProgress(result);
        setProblem(null);
      } catch (e) {
        setProblem(chunkProblem(e, part));
      } finally {
        recorder.deleteFile(uri);
        setWorking(null);
      }
      if (!result) return;
      if (!result.accepted) {
        setNotice({ title: `Part ${part} wasn't kept`, reason: result.reasonLabel });
        return;
      }
      setNotice(null);
      if (part < PART_COUNT) setStep(part + 1);
      else await make();
    },
    [api, consentId, make, recorder, step],
  );

  const clip = useClip({
    recorder,
    mic,
    limitMs: PART_MS,
    onLimit: (uri) => void send(uri),
    onInterrupted: () => setProblem(busyProblem),
  });

  const toggle = useCallback(async () => {
    if (clip.recording) {
      await clip.discard();
      return;
    }
    const outcome = await clip.start();
    setProblem(outcome === 'busy' ? busyProblem : outcome === 'denied' ? deniedProblem : null);
  }, [clip]);

  const phase: UseEnrolment['phase'] = made
    ? 'done'
    : (working ?? (clip.recording ? 'recording' : createFailed ? 'retryCreate' : 'ready'));

  return {
    step,
    phase,
    level: clip.level,
    progress,
    notice,
    problem,
    page: made,
    toggle,
    retryCreate: make,
    close: clip.discard,
  };
}
