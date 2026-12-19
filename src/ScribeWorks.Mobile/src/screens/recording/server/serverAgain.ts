import type { LanguageSpan } from '../../../core/languages/spans';
import type { RecordingsRepo } from '../../../core/recordings/RecordingsRepo';
import type { LocalRecording, ServerRun, TranscribeOn } from '../../../core/recordings/types';
import type {
  SpeechModelOption,
  TranscriptionApi,
} from '../../../core/transcription/TranscriptionApi';
import { ApiFailure, type ServerTranscriptionStatus } from '../../../core/upload/RecordingsApi';

// What a person reads when the server turns a request down or can't be reached. The server's own codes are never shown.
export function serverRefusal(error: unknown): string {
  if (error instanceof ApiFailure) {
    if (error.kind === 'offline') {
      return "Couldn't reach your server. Check the connection and try again.";
    }
    if (error.kind === 'client' && error.status === 409) {
      if (error.message.startsWith('transcript_busy')) {
        return 'Your server is still working on this recording. Try again when it has finished.';
      }
      if (error.message.startsWith('no_audio_on_server')) {
        return "Your server doesn't have this recording's audio, so it can't transcribe it.";
      }
      if (error.message.startsWith('server_transcription_off')) {
        return 'Your server is not transcribing recordings right now.';
      }
    }
    if (error.kind === 'client' && error.status === 404) {
      return "Your server doesn't have this recording any more.";
    }
  }
  return "Your server didn't take the request. Try again in a moment.";
}

const running = new Set<ServerRun['state']>(['waiting_audio', 'queued', 'running']);

// The row after the server took the request. The lines already on it stay until the server's replace them.
function onServerPatch(
  rec: LocalRecording,
  status: ServerTranscriptionStatus,
  model: TranscribeOn | undefined,
): Partial<LocalRecording> {
  const state = running.has(status.state as ServerRun['state'])
    ? (status.state as ServerRun['state'])
    : 'queued';
  const modelLabel = status.modelLabel ?? model?.modelLabel ?? rec.transcribeOn?.modelLabel;
  return {
    stage: 'on_server',
    progress: 1,
    error: undefined,
    transcribeOn: model ?? rec.transcribeOn,
    // The server's lines replace whatever the phone still had to send.
    transcriptPending: false,
    server: { state, progressPct: status.progressPct, ...(modelLabel ? { modelLabel } : {}) },
  };
}

export interface AskServerDeps {
  repo: RecordingsRepo;
  api: TranscriptionApi;
  kick: () => void;
}

// One request to K4, then the row waits for the server. `model` is the one picked in Transcribe again; without it the
// server uses the recording's own. A cloud model the person hasn't agreed to is never sent.
export async function askServer(
  deps: AskServerDeps,
  rec: LocalRecording,
  model?: SpeechModelOption,
): Promise<void> {
  if (!rec.serverId) throw new Error("This recording isn't on your server yet.");
  if (model?.needsConsent) {
    throw new Error('Agree to send audio to that provider in Settings before using this model.');
  }
  const status = await deps.api.transcribeOnServer(rec.serverId, model?.ref);
  const on: TranscribeOn | undefined = model
    ? { where: 'server', model: model.ref, modelLabel: model.name }
    : undefined;
  const current = await deps.repo.get(rec.id);
  if (!current || current.deletedAt) return;
  await deps.repo.update(rec.id, onServerPatch(current, status, on));
  deps.kick();
}

// The languages the phone's replace needs: the row's own, else the one language it heard, else the person's list.
export function languagesToSend(rec: LocalRecording, listed: readonly string[]): LanguageSpan[] {
  if (rec.languages?.length) return [...rec.languages];
  if (rec.language) return [{ fromMs: 0, codes: [rec.language] }];
  return [{ fromMs: 0, codes: [...listed] }];
}

// The phone takes the recording. transcribeOn goes in the same update that queues the row, so the upload stage never
// sees a queued row that still names the server. transcriptPending is set with or without a serverId: the server may
// hold the recording already, and the phone's lines have to replace whatever it has.
export async function requeueOnPhone(
  repo: RecordingsRepo,
  rec: LocalRecording,
  listed: readonly string[],
  spans: LanguageSpan[] | null = null,
): Promise<void> {
  await repo.clearSegments(rec.id);
  await repo.update(rec.id, {
    transcribeOn: undefined,
    server: undefined,
    stage: 'queued',
    progress: 0,
    error: undefined,
    transcription: undefined,
    transcriptPending: true,
    languages: spans ?? languagesToSend(rec, listed),
  });
}
