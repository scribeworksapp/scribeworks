import type { Stage } from '../core/pipeline/Pipeline';
import { uploadAccepts } from '../core/pipeline/Pipeline';
import type { LocalRecording } from '../core/recordings/types';
import { ApiFailure, type RecordingsApi } from '../core/upload/RecordingsApi';
import type { SpeakerWindowStore } from '../core/speakers/SpeakerWindowStore';
import type { UploadSettings } from '../core/upload/UploadSettings';
import type { MobileDataOnce } from '../core/upload/MobileDataOnce';
import { cleanUpAudio, hasLocalAudioOnServer } from './audioHousekeeping';
import { buildCreateRequest, buildReplaceRequest, transcriptionDetails } from './createRequest';

export const maxTries = 8;
const FIRST_DELAY_MS = 5_000;
const MAX_DELAY_MS = 10 * 60_000;

// 5 s doubling to 10 min, scaled by 0.5-1 so phones don't retry in step.
export function backoffMs(attempt: number, random: number): number {
  const base = Math.min(MAX_DELAY_MS, FIRST_DELAY_MS * 2 ** attempt);
  return Math.round(base * (0.5 + random / 2));
}

export interface UploadStageDeps {
  api: RecordingsApi;
  settings: UploadSettings;
  phoneName: string;
  // True when the current connection may carry the upload (Wi-Fi, or any when useMobileData).
  networkAllowed: (useMobileData: boolean) => Promise<boolean>;
  sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  random: () => number;
  removeFile: (uri: string) => Promise<void>;
  windows: SpeakerWindowStore;
  now: () => string;
  // Recordings let go out over mobile data just this once; consumed when the row is uploaded.
  mobileDataOnce?: MobileDataOnce;
}

// An uploaded row whose audio the person asked to send just this once ("Upload audio for this one").
function wantsAudioOnce(rec: LocalRecording): boolean {
  return (
    rec.stage === 'uploaded' &&
    rec.uploadAudioOnce === true &&
    rec.audioUri !== null &&
    !rec.audioUploaded
  );
}

// A row on the server whose phone transcript is newer than the server's (a Transcribe again not yet sent). A row the
// server transcribes has no phone transcript to send.
function wantsReplace(rec: LocalRecording): boolean {
  return rec.serverId !== undefined && rec.transcriptPending === true && !rec.transcribeOn;
}

// Queued for the phone to transcribe. A row the server transcribes is queued for this stage instead, and resume() puts
// it back there while a send runs, so for that row it says nothing.
function queuedForThePhone(rec: LocalRecording | null | undefined): boolean {
  return rec?.stage === 'queued' && !rec.transcribeOn;
}

// Any stage: a row on the server whose audio is flagged to go just this once and hasn't gone yet.
function isAudioOnceSend(rec: LocalRecording): boolean {
  return (
    rec.serverId !== undefined &&
    rec.uploadAudioOnce === true &&
    rec.audioUri !== null &&
    !rec.audioUploaded
  );
}

// RecordingsApi takes no signal, so the stage stops waiting for the request when the signal aborts: the drain
// returns at once and the row goes back to where it was, instead of holding a closing window open.
function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new Error('Upload aborted'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new Error('Upload aborted'));
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

// The server's answer to a create when it won't transcribe (the admin switched it off, or nothing is on offer).
function isServerTranscriptionOff(error: unknown): boolean {
  return (
    error instanceof ApiFailure &&
    error.kind === 'client' &&
    error.status === 409 &&
    error.message.startsWith('server_transcription_off')
  );
}

export function createUploadStage(deps: UploadStageDeps): Stage {
  const { api, settings } = deps;
  return {
    name: 'upload',
    accepts: (rec) =>
      uploadAccepts(rec) ||
      hasLocalAudioOnServer(rec) ||
      wantsAudioOnce(rec) ||
      (rec.stage === 'uploaded' && wantsReplace(rec)),
    async run(initial, { repo, signal }) {
      if (initial.stage === 'uploaded' && !wantsAudioOnce(initial) && !wantsReplace(initial)) {
        await cleanUpAudio(initial, {
          repo,
          removeFile: deps.removeFile,
          windows: deps.windows,
          now: deps.now,
          keepAudioDays: settings.get().keepAudioDays,
        });
        return;
      }
      const { uploadAudio, useMobileData } = settings.get();
      if (
        !(await deps.networkAllowed(
          useMobileData || (deps.mobileDataOnce?.has(initial.id) ?? false),
        ))
      ) {
        await repo.update(initial.id, { stage: 'waiting_network' });
        return;
      }
      await repo.update(initial.id, { stage: 'uploading', error: undefined });

      // Transcribe again clears the lines and queues the row while a send may be in flight; the send then stops and
      // writes nothing, so the new run is not overwritten and no empty transcript goes out. Only 'queued' counts:
      // resume() can put an 'uploading' row back to 'transcribed' while a send runs.
      const requeued = async () => queuedForThePhone(await repo.get(initial.id));

      // Which send is in flight, so a refusal clears the flag of that send and no other.
      let step = 'create' as 'create' | 'transcript' | 'audio';
      const attempt = async () => {
        let rec = (await repo.get(initial.id)) ?? initial;
        step = 'create';
        if (queuedForThePhone(rec)) return;
        if (!rec.serverId) {
          // A row the server transcribes goes without lines: the server fills them in.
          const forServer = !!rec.transcribeOn;
          const segments = forServer ? [] : await repo.segments(rec.id);
          const turns = rec.speakers?.state === 'done' ? await repo.turns(rec.id) : undefined;
          if (await requeued()) return;
          let created: { id: string };
          try {
            created = await abortable(
              api.createRecording(
                buildCreateRequest(rec, segments, deps.phoneName, turns, transcriptionDetails(rec)),
              ),
              signal,
            );
          } catch (error) {
            if (!forServer || signal.aborted || !isServerTranscriptionOff(error)) throw error;
            // The server won't transcribe: nothing was created there, so the phone does it.
            await repo.update(rec.id, {
              transcribeOn: undefined,
              server: undefined,
              stage: 'queued',
              progress: 0,
              error: undefined,
            });
            return;
          }
          // The server has the old transcript if the row was queued meanwhile, so the new one still has to go.
          const queued = await requeued();
          rec = await repo.update(rec.id, {
            serverId: created.id,
            ...(queued ? { transcriptPending: true } : {}),
          });
          if (queued) return;
        }
        if (wantsReplace(rec)) {
          step = 'transcript';
          const segments = await repo.segments(rec.id);
          const turns = rec.speakers?.state === 'done' ? await repo.turns(rec.id) : undefined;
          if (await requeued()) return;
          await abortable(
            api.replaceTranscript(
              rec.serverId as string,
              buildReplaceRequest(
                rec,
                segments,
                deps.phoneName,
                deps.now(),
                turns,
                transcriptionDetails(rec),
              ),
            ),
            signal,
          );
          if (await requeued()) return;
          rec = await repo.update(rec.id, { transcriptPending: false });
        }
        step = 'audio';
        // A row the server transcribes always sends its audio: the server has nothing else to work from.
        if (rec.transcribeOn && !rec.audioUri && !rec.audioUploaded) {
          throw new ApiFailure('client', undefined, 'There is no audio on this phone to send');
        }
        if (
          (uploadAudio || rec.uploadAudioOnce || rec.transcribeOn) &&
          rec.audioUri &&
          !rec.audioUploaded
        ) {
          await abortable(api.putAudio(rec.serverId as string, rec.audioUri, rec.mimeType), signal);
          await repo.update(rec.id, { audioUploaded: true, uploadAudioOnce: false });
        }
        if (await requeued()) return;
        if (rec.transcribeOn) {
          // The audio stays on the phone until the lines arrive (the person may transcribe it on the phone instead).
          // Speakers wait for the server's lines.
          await repo.update(rec.id, {
            stage: 'on_server',
            progress: 1,
            uploadedAt: deps.now(),
            server: { state: 'queued', progressPct: null },
            ...(rec.speakers
              ? { speakers: { ...rec.speakers, state: 'skipped', where: 'server' } }
              : {}),
          });
        } else {
          await repo.update(rec.id, { stage: 'uploaded', progress: 1, uploadedAt: deps.now() });
        }
        deps.mobileDataOnce?.consume(rec.id);
      };

      for (let tries = 1; ; tries++) {
        try {
          await attempt();
          return;
        } catch (error) {
          if (await requeued()) {
            if (signal.aborted) throw error;
            if (!(error instanceof ApiFailure)) throw error;
            return;
          }
          if (signal.aborted) {
            // Not a failure: the row goes back to the stage it was in, to be picked up by the next drain.
            await repo.update(initial.id, { stage: initial.stage });
            throw error;
          }
          if (!(error instanceof ApiFailure)) throw error;
          if (error.kind === 'pending') {
            await repo.update(initial.id, { stage: 'waiting_approval' });
            return;
          }
          const retryable = error.kind === 'server' || error.kind === 'offline';
          if (!retryable || tries >= maxTries) {
            // A row already on the server goes back to uploaded. A send the server refused (not a failure that
            // may pass) drops its flag, so a kick doesn't send it again; a retryable failure keeps it. A new
            // transcript also outlives a sign-out: only a refusal of the request itself drops it.
            const onceSend = isAudioOnceSend(initial);
            const replaceFailed = step === 'transcript';
            await repo.update(initial.id, {
              stage: onceSend || replaceFailed ? 'uploaded' : 'failed',
              error: { stage: 'upload', message: error.message },
              ...(onceSend && !retryable && step === 'audio' ? { uploadAudioOnce: false } : {}),
              ...(replaceFailed && error.kind === 'client' ? { transcriptPending: false } : {}),
            });
            return;
          }
          await deps.sleep(backoffMs(tries - 1, deps.random()), signal);
        }
      }
    },
  };
}
