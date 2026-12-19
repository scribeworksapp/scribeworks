import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { createProfile, sendChunk } from '../../../api/voiceProfile';
import type { ChunkResult, VoiceProfilePage } from '../../../api/voiceProfileTypes';
import { CheckIcon, StopIcon } from '../../../components/icons';
import { LevelMeter } from './read/LevelMeter';
import { MicNotice } from './read/MicNotice';
import { MicrophonePicker } from './read/MicrophonePicker';
import {
  PART_COUNT,
  PART_MS,
  barPct,
  errorCode,
  markPct,
  partKeptLabel,
  readProblem,
  speechSoFarLabel,
  stepStatus,
  wholeSeconds,
  type Problem,
  type ReadPhase,
} from './read/readSteps';
import { useMicrophones } from './read/useMicrophones';
import { PartWarning } from './states/PartWarning';
import { LEVEL_SAMPLE_MS, useMicChunk } from './useMicChunk';

export type ReadPassageFlowProps = {
  page: VoiceProfilePage;
  consentId: string;
  onDone: (page: VoiceProfilePage) => void;
  onClose: () => void;
};

type Totals = { total: number; needed: number; minimum: number };

// What "Try again" repeats: sending the same audio, or making the profile.
type Retry = { kind: 'send'; step: number; blob: Blob } | { kind: 'create' };

// W3: read three passages aloud. Each part records until it stops by itself, goes to the server to be checked and is
// then forgotten; after part 3 the profile is made.
export function ReadPassageFlow({ page, consentId, onDone, onClose }: ReadPassageFlowProps) {
  const mic = useMicChunk();
  const microphones = useMicrophones(mic.state === 'recording');
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const [step, setStep] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<ReadPhase | null>(null);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [keptLabel, setKeptLabel] = useState<string | null>(null);
  const [rejected, setRejected] = useState<ChunkResult | null>(null);
  const [problem, setProblem] = useState<(Problem & { retry: Retry | null }) | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const fail = useCallback((error: unknown, at: number, phase: ReadPhase, retry: Retry) => {
    if (!mounted.current) return;
    const found = readProblem(errorCode(error), at, phase);
    setProblem({ ...found, retry: found.action === 'retry' ? retry : null });
    setBusy(null);
  }, []);

  const create = useCallback(async () => {
    setBusy('create');
    setProblem(null);
    try {
      const made = await createProfile(consentId);
      if (mounted.current) onDone(made);
    } catch (error) {
      fail(error, PART_COUNT, 'create', { kind: 'create' });
    }
  }, [consentId, fail, onDone]);

  const submit = useCallback(
    async (at: number, blob: Blob) => {
      setBusy('send');
      setProblem(null);
      let result: ChunkResult;
      try {
        result = await sendChunk(consentId, at, blob);
      } catch (error) {
        fail(error, at, 'send', { kind: 'send', step: at, blob });
        return;
      }
      if (!mounted.current) return;
      setTotals({
        total: result.totalSpeechMs,
        needed: result.neededMs,
        minimum: result.minimumMs,
      });
      if (!result.accepted) {
        setRejected(result);
        setBusy(null);
        return;
      }
      setKeptLabel(partKeptLabel(at, result.speechMs));
      if (at < PART_COUNT) {
        setStep(at + 1);
        setBusy(null);
      } else {
        await create();
      }
    },
    [consentId, create, fail],
  );

  // Starts (or restarts) the microphone for the current part.
  useEffect(() => {
    void mic.start(picked);
  }, [mic.start, step, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = useCallback(async () => {
    let blob: Blob;
    try {
      blob = await mic.stop();
    } catch {
      return;
    }
    await submit(step, blob);
  }, [mic, step, submit]);
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });

  // The part stops by itself after PART_MS of recording.
  useEffect(() => {
    if (mic.state !== 'recording') return;
    const timer = setTimeout(() => void finishRef.current(), PART_MS);
    return () => clearTimeout(timer);
  }, [mic.state, step, attempt]);

  const readAgain = () => {
    setRejected(null);
    setProblem(null);
    setAttempt((n) => n + 1);
  };

  const stopAndReadAgain = async () => {
    try {
      await mic.stop();
    } catch {
      // Nothing was recording: starting over is all that's left.
    }
    readAgain();
  };

  // Another microphone starts the part again: one part is never two recordings.
  const pickMicrophone = (deviceId: string) => {
    setPicked(deviceId);
    void stopAndReadAgain();
  };

  const act = (found: Problem & { retry: Retry | null }) => {
    if (found.action === 'restart') onClose();
    else if (found.action === 'again') readAgain();
    else if (found.retry?.kind === 'send') void submit(found.retry.step, found.retry.blob);
    else if (found.retry?.kind === 'create') void create();
  };

  const actionLabel = (found: Problem) =>
    found.action === 'retry'
      ? 'Try again'
      : found.action === 'restart'
        ? 'Start again'
        : found.action === 'again'
          ? `Read part ${step} again`
          : null;

  const micBlocked = mic.state === 'denied' || mic.state === 'unsupported';
  const waiting = busy === null && !rejected && !problem && !micBlocked;
  const passage = page.passages[step - 1];

  return (
    <div data-testid="read-passage-flow" className="panel grid gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-ink">Read this aloud</h2>
        <ol className="flex items-center gap-2 text-meta font-semibold">
          {Array.from({ length: PART_COUNT }, (_, index) => {
            const part = index + 1;
            const status = stepStatus(part, step);
            return (
              <Fragment key={part}>
                {index > 0 && (
                  <li role="presentation" className="w-6.5 border-t-[1.5px] border-edge-strong" />
                )}
                <li
                  aria-current={status === 'current' ? 'step' : undefined}
                  className={`flex items-center gap-1.5 ${status === 'current' ? 'text-ink' : 'text-ink-muted'}`}
                >
                  <span
                    className={`inline-flex size-5.5 items-center justify-center rounded-full border-[1.5px] text-xs ${status === 'done' ? 'border-ok bg-ok text-panel' : status === 'current' ? 'border-ink text-ink' : 'border-edge-strong text-ink-muted'}`}
                  >
                    {status === 'done' ? <CheckIcon size={12} /> : part}
                  </span>
                  Part {part}
                  {status === 'done' && <span className="sr-only"> done</span>}
                </li>
              </Fragment>
            );
          })}
        </ol>
      </div>
      <p className="-mt-2 text-meta text-ink-muted">
        Read at your normal pace, as you would in a meeting. It moves on by itself after about 10
        seconds of speech.
      </p>
      <p
        data-testid="passage"
        className="rounded-panel border border-edge bg-ground px-6 py-5 text-xl leading-9 text-ink"
      >
        {passage}
      </p>

      {waiting && mic.state === 'asking' && <p role="status">Waiting for the microphone…</p>}
      {waiting && mic.state === 'recording' && (
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-2 text-meta font-bold tracking-wider text-signal-text uppercase">
            <span aria-hidden="true" className="size-2.5 rounded-full bg-signal" />
            Listening
          </span>
          <LevelMeter levels={mic.levels} sampleMs={LEVEL_SAMPLE_MS} />
          <MicrophonePicker
            microphones={microphones}
            deviceId={mic.deviceId}
            onPick={pickMicrophone}
          />
        </div>
      )}
      {busy && (
        <p role="status">{busy === 'create' ? 'Making your profile…' : `Checking part ${step}…`}</p>
      )}

      <MicNotice state={mic.state} onTryAgain={readAgain} />
      {rejected && rejected.reasonLabel && (
        <PartWarning step={step} reasonLabel={rejected.reasonLabel} onReadAgain={readAgain} />
      )}
      {problem && (
        <div role="alert" className="grid gap-2">
          <p>{problem.message}</p>
          {actionLabel(problem) && problem.action !== 'none' && (
            <div>
              <button type="button" className="btn-signal" onClick={() => act(problem)}>
                {actionLabel(problem)}
              </button>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-1.5">
        <div className="flex justify-between text-meta text-ink-muted">
          <span>Speech so far</span>
          <b className="text-ink">{speechSoFarLabel(totals?.total ?? 0, totals?.needed ?? null)}</b>
        </div>
        <div
          role="progressbar"
          aria-label="Speech so far"
          aria-valuemin={0}
          aria-valuemax={totals?.needed ?? 0}
          aria-valuenow={totals?.total ?? 0}
          className="relative h-2.5 rounded-full bg-edge"
        >
          <span
            data-testid="speech-bar"
            className="block h-full rounded-full bg-ok"
            style={{ width: `${totals ? barPct(totals.total, totals.needed) : 0}%` }}
          />
          {totals && (
            <span
              data-testid="speech-minimum"
              title="20 s at least"
              className="absolute -top-1 h-4.5 w-0.5 bg-ink"
              style={{ left: `${markPct(totals.minimum, totals.needed)}%` }}
            />
          )}
        </div>
        <div className="relative flex h-4 text-xs text-ink-muted">
          <span>{keptLabel}</span>
          {totals && (
            <span
              className="absolute -translate-x-1/2 whitespace-nowrap"
              style={{ left: `${markPct(totals.minimum, totals.needed)}%` }}
            >{`${wholeSeconds(totals.minimum)} s at least`}</span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <p className="grow text-meta text-ink-muted">
          Each part is checked on {page.serverName}, then its audio is deleted.
        </p>
        <button type="button" className="btn-ghost" onClick={onClose}>
          Cancel
        </button>
        {mic.state === 'recording' && (
          <button
            type="button"
            className="btn-ghost gap-1.5"
            onClick={() => void stopAndReadAgain()}
          >
            <StopIcon className="size-3.5" />
            Stop and read again
          </button>
        )}
      </div>
    </div>
  );
}
