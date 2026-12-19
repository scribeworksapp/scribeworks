import { createLiveConnection } from '@scribeworks/core';
import { appVersionHeader } from '../src/auth/appVersionHeader';
import { createFakeAuthHeaderSource } from '../src/auth/fakeAuthHeaderSource';
import { createPhoneClients } from '../src/compat/phoneClients';
import { createFakeSessionStore } from '../src/core/session/fakeSessionStore';
import { liveConnector } from '../src/live/startLive';
import { createRecordingPorts, type RecordedCall } from './recordingPorts';
import type { JourneyContext, Step } from './Step';

export const PROTOCOL = 1;

export interface StepReport {
  name: string;
  ok: boolean;
  detail: string | null;
  calls: RecordedCall[];
}

export interface JourneyReport {
  protocol: number;
  app: string;
  steps: StepReport[];
}

export interface JourneyOptions {
  env: Record<string, string | undefined>;
  app: string;
  steps: readonly Step[];
  fetch: typeof fetch;
  // Everything that isn't the report goes here (stderr).
  log(message: string): void;
  // How long one atEnd closer gets before the journey moves on. Default 5000.
  closeTimeoutMs?: number;
}

// K3's exit codes: 0 passed, 1 a step failed, 2 the journey could not run. The report is null in the last case.
export interface JourneyOutcome {
  exitCode: 0 | 1 | 2;
  report: JourneyReport | null;
}

const SETTINGS = [
  'SCRIBEWORKS_JOURNEY_SERVER',
  'SCRIBEWORKS_JOURNEY_CODE',
  'SCRIBEWORKS_JOURNEY_VERIFIER',
] as const;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// A closer that never settles (a SignalR stop waiting on a socket) must not end the run: with nothing else pending, Node
// exits with code 13 before the report is printed. The timer also keeps the event loop alive while we wait.
function closeWithin(close: () => Promise<void>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`did not finish in ${ms} ms`)), ms);
  });
  return Promise.race([close(), timeout]).finally(() => clearTimeout(timer));
}

// Runs every step in order, each even when an earlier one failed, then the atEnd closers.
export async function runJourney(options: JourneyOptions): Promise<JourneyOutcome> {
  const missing = SETTINGS.filter((name) => !options.env[name]);
  if (missing.length > 0) {
    options.log(`Cannot run: ${missing.join(', ')} not set`);
    return { exitCode: 2, report: null };
  }

  const recording = createRecordingPorts(options.fetch);
  const session = createFakeSessionStore();
  const clients = createPhoneClients(
    session,
    recording.ports,
    createFakeAuthHeaderSource(session, options.app),
  );
  const closers: (() => Promise<void>)[] = [];
  const older = options.env.SCRIBEWORKS_JOURNEY_OLDER === '1';
  const context: JourneyContext = {
    signIn: {
      server: options.env.SCRIBEWORKS_JOURNEY_SERVER!,
      code: options.env.SCRIBEWORKS_JOURNEY_CODE!,
      verifier: options.env.SCRIBEWORKS_JOURNEY_VERIFIER!,
      headers: appVersionHeader(options.app),
    },
    session,
    ports: recording.ports,
    clients,
    connectLive: liveConnector(session, createLiveConnection),
    lastReply: recording.lastReply,
    olderServer: older,
    ids: new Map(),
    atEnd: (close) => void closers.push(close),
  };

  const reports: StepReport[] = [];
  for (const step of options.steps) {
    const calls = recording.startStep();
    let ok = true;
    let detail: string | null = null;
    try {
      await step.run(context);
    } catch (error) {
      ok = false;
      detail = messageOf(error);
      if (older && step.olderServer) {
        try {
          await step.olderServer(context);
          ok = true;
          detail = 'older server';
        } catch (olderError) {
          detail = `${detail}; older server: ${messageOf(olderError)}`;
        }
      }
    }
    options.log(`${ok ? 'ok  ' : 'FAIL'} ${step.name}${detail ? `: ${detail}` : ''}`);
    reports.push({ name: step.name, ok, detail, calls: [...calls] });
  }

  for (const close of closers) {
    try {
      await closeWithin(close, options.closeTimeoutMs ?? 5000);
    } catch (error) {
      options.log(`Closing failed: ${messageOf(error)}`);
    }
  }

  const report: JourneyReport = { protocol: PROTOCOL, app: options.app, steps: reports };
  return { exitCode: reports.every((r) => r.ok) ? 0 : 1, report };
}
