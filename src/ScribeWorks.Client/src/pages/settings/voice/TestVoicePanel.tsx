import { useCallback, useEffect, useRef, useState } from 'react';
import { testVoice } from '../../../api/voiceProfile';
import type { TestResult } from '../../../api/voiceProfileTypes';
import { MicNotice } from './read/MicNotice';
import { TEST_MS, errorCode, strengthWords, testProblem } from './read/readSteps';
import { useMicChunk } from './useMicChunk';

// S5 pills (mock-up .res .pill): Strong p-ok, OK p-run, Weak p-wait.
const strengthTint = {
  strong: 'bg-ok-soft text-ok',
  ok: 'bg-info-soft text-info',
  weak: 'bg-wait-soft text-wait',
} as const;

export type TestVoicePanelProps = { onClose: () => void };

// S5: say a few words and see how well they match the profile: Strong, OK or Weak, never a number.
export function TestVoicePanel({ onClose }: TestVoicePanelProps) {
  const mic = useMicChunk();
  const [attempt, setAttempt] = useState(0);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    void mic.start();
  }, [mic.start, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = useCallback(async () => {
    let blob: Blob;
    try {
      blob = await mic.stop();
    } catch {
      return;
    }
    setChecking(true);
    try {
      const answer = await testVoice(blob);
      if (mounted.current) setResult(answer);
    } catch (error) {
      if (mounted.current) setProblem(testProblem(errorCode(error)));
    } finally {
      if (mounted.current) setChecking(false);
    }
  }, [mic]);
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });

  // Up to TEST_MS of recording; Stop ends it early.
  useEffect(() => {
    if (mic.state !== 'recording') return;
    const timer = setTimeout(() => void finishRef.current(), TEST_MS);
    return () => clearTimeout(timer);
  }, [mic.state, attempt]);

  const again = () => {
    setResult(null);
    setProblem(null);
    setAttempt((n) => n + 1);
  };

  const words = result ? strengthWords[result.strength] : null;

  return (
    <div data-testid="test-voice-panel" className="panel grid gap-3 p-6">
      <h2 className="text-xl font-bold text-ink">Test it</h2>
      {!result && !problem && (
        <p className="text-ink-muted">Say a few words, as you would in a meeting.</p>
      )}
      {mic.state === 'asking' && <p role="status">Waiting for the microphone…</p>}
      {mic.state === 'recording' && (
        <p className="font-bold tracking-wider text-signal-text uppercase">Listening</p>
      )}
      {checking && <p role="status">Checking…</p>}
      <MicNotice state={mic.state} onTryAgain={again} />
      {problem && <p role="alert">{problem}</p>}
      {result && words && (
        <div
          data-testid="test-result"
          data-strength={result.strength}
          className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-0.5 rounded-xl border border-edge bg-panel p-3"
        >
          <span
            role="img"
            aria-label={result.label}
            className={`row-span-2 min-w-14 rounded-full px-2.5 py-0.5 text-center text-meta font-bold ${strengthTint[result.strength]}`}
          >
            {result.strength === 'strong' ? 'Strong' : result.strength === 'ok' ? 'OK' : 'Weak'}
          </span>
          <b className="text-ink">{words.heading}</b>
          <span className="text-ink-muted">{words.line}</span>
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        {mic.state === 'recording' && (
          <button type="button" className="btn-signal" onClick={() => void finish()}>
            Stop
          </button>
        )}
        {(result || problem) && (
          <button type="button" className="btn-ghost" onClick={again}>
            Test again
          </button>
        )}
        <button type="button" className="btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
