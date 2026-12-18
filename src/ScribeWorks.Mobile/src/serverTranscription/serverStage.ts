import { serverAccepts, type Stage } from '../core/pipeline/Pipeline';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { LocalRecording } from '../core/recordings/types';
import {
  ApiFailure,
  type RecordingsApi,
  type ServerRecordingPage,
} from '../core/upload/RecordingsApi';

export interface ServerStageDeps {
  repo: RecordingsRepo;
  recordingsApi: RecordingsApi;
  // Epoch ms, compared with server.checkAfter.
  now: () => number;
}

// How soon a row is asked about again: while the server works, and when it can't answer or isn't sure.
export const WORKING_RECHECK_MS = 5_000;
export const WAITING_RECHECK_MS = 60_000;
export const OFFLINE_RECHECK_MS = 30_000;
// A server that still says it has no audio this soon after the audio went may just not have caught up yet.
export const AUDIO_GRACE_MS = 60_000;

const deletedMessage =
  'This recording was deleted on the server, so there are no lines to wait for.';
const noAudioMessage =
  'The server has no audio for this recording and this phone no longer has the file.';
const failedFallback = 'The server could not transcribe this recording.';

// The stage after upload: asks the server how its transcription of an uploaded row is going, and takes the lines when done.
// The row stays on_server until the lines are stored, so an app that dies at any point asks again and takes them again.
export function createServerStage(deps: ServerStageDeps): Stage {
  const { repo, recordingsApi, now } = deps;

  // The person can act while a read is in flight (Transcribe on this phone), so each write starts from a fresh read.
  async function stillOnServer(id: string): Promise<LocalRecording | null> {
    const current = await repo.get(id);
    return current && !current.deletedAt && current.stage === 'on_server' ? current : null;
  }

  async function failRow(id: string, message: string, server?: LocalRecording['server']) {
    await repo.update(id, {
      stage: 'failed',
      error: { stage: 'server', message },
      ...(server ? { server } : {}),
    });
  }

  async function takeLines(
    rec: LocalRecording,
    page: ServerRecordingPage,
    end: Pick<LocalRecording, 'transcribeOn' | 'server'>,
  ) {
    // Clear, then append, then one row update: dying after the first two leaves the row on_server and the next run
    // does them again from the start.
    await repo.clearSegments(rec.id);
    await repo.appendSegments(
      rec.id,
      page.segments.map((s) => ({ startMs: s.startMs, endMs: s.endMs, text: s.text })),
    );
    // The person may have chosen Transcribe on this phone meanwhile: their choice stands and these lines go.
    if (!(await stillOnServer(rec.id))) {
      await repo.clearSegments(rec.id);
      return;
    }
    // Keep audio is the upload stage's: it cleans up every uploaded row.
    await repo.update(rec.id, {
      stage: 'uploaded',
      progress: 1,
      error: undefined,
      words: page.words,
      language: page.language,
      engine: page.engine,
      ...end,
    });
  }

  // The server has this recording from before and nobody asked it to transcribe: its create answered with the recording
  // it already had, for example after the app was installed again. Its lines are the recording's own, so the row becomes
  // an ordinary uploaded one. Without lines the phone transcribes, and its transcript replaces the empty one.
  async function takeEarlierOrTranscribe(rec: LocalRecording, page: ServerRecordingPage) {
    if (page.segments.length > 0 || !rec.audioUri) {
      await takeLines(rec, page, { transcribeOn: undefined, server: undefined });
      return;
    }
    await repo.update(rec.id, {
      stage: 'queued',
      progress: 0,
      error: undefined,
      transcribeOn: undefined,
      server: undefined,
      transcriptPending: true,
    });
  }

  async function sendAgainOrFail(rec: LocalRecording, page: ServerRecordingPage) {
    const sentAt = rec.uploadedAt ? Date.parse(rec.uploadedAt) : NaN;
    if (!Number.isNaN(sentAt) && now() - sentAt < AUDIO_GRACE_MS) {
      await repo.update(rec.id, {
        server: waiting(rec, page, now() + WAITING_RECHECK_MS, 'waiting_audio'),
      });
      return;
    }
    if (rec.audioUri) {
      // The server lost the audio (a restore, or removed there): send it again. The row keeps its server id.
      await repo.update(rec.id, {
        stage: 'queued',
        audioUploaded: false,
        progress: 0,
        error: undefined,
        server: undefined,
      });
      return;
    }
    await failRow(rec.id, noAudioMessage, {
      state: 'failed',
      progressPct: null,
      errorLabel: noAudioMessage,
    });
  }

  function waiting(
    rec: LocalRecording,
    page: ServerRecordingPage,
    checkAfter: number,
    state: NonNullable<LocalRecording['server']>['state'],
  ): NonNullable<LocalRecording['server']> {
    const modelLabel = page.transcription.modelLabel ?? rec.server?.modelLabel;
    return {
      state,
      progressPct: state === 'running' ? page.transcription.progressPct : null,
      ...(modelLabel ? { modelLabel } : {}),
      checkAfter,
    };
  }

  return {
    name: 'server',
    accepts: (rec) => serverAccepts(rec, now()),
    async run(initial, { signal }) {
      if (!initial.serverId) {
        // Nothing on the server to ask about: send it again.
        await repo.update(initial.id, { stage: 'queued', progress: 0, server: undefined });
        return;
      }
      let page: ServerRecordingPage;
      try {
        page = await recordingsApi.getRecording(initial.serverId);
      } catch (error) {
        if (signal.aborted) throw error;
        if (!(error instanceof ApiFailure)) throw error;
        const rec = await stillOnServer(initial.id);
        if (!rec) return;
        if (error.kind === 'client' && error.status === 404) {
          await failRow(rec.id, deletedMessage, { state: 'failed', progressPct: null });
          return;
        }
        // Offline, a server error, a refused or ended sign-in: the row waits and is asked again.
        await repo.update(rec.id, {
          server: {
            ...(rec.server ?? { state: 'queued', progressPct: null }),
            checkAfter: now() + OFFLINE_RECHECK_MS,
          },
        });
        return;
      }
      if (signal.aborted) return;

      const rec = await stillOnServer(initial.id);
      if (!rec) return;
      const status = page.transcription;

      switch (status.state) {
        case 'done': {
          const modelLabel = status.modelLabel ?? rec.server?.modelLabel;
          await takeLines(rec, page, {
            transcribeOn: rec.transcribeOn,
            server: { state: 'done', progressPct: 100, ...(modelLabel ? { modelLabel } : {}) },
          });
          return;
        }
        case 'none':
          await takeEarlierOrTranscribe(rec, page);
          return;
        case 'failed': {
          const message = status.errorLabel ?? failedFallback;
          await failRow(rec.id, message, {
            state: 'failed',
            progressPct: null,
            errorLabel: message,
            ...(status.modelLabel ? { modelLabel: status.modelLabel } : {}),
          });
          return;
        }
        case 'waiting_audio':
          await sendAgainOrFail(rec, page);
          return;
        case 'queued':
        case 'running':
          await repo.update(rec.id, {
            server: waiting(rec, page, now() + WORKING_RECHECK_MS, status.state),
          });
          return;
        default:
          // A state this build doesn't know: nothing says it is finished, so ask again later.
          await repo.update(rec.id, {
            server: {
              ...(rec.server ?? { state: 'queued', progressPct: null }),
              checkAfter: now() + WAITING_RECHECK_MS,
            },
          });
      }
    },
  };
}
