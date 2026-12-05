import { defaultTitle } from '../../core/recordings/defaultTitle';
import type { Pipeline } from '../../core/pipeline/Pipeline';
import type { RecordingsRepo } from '../../core/recordings/RecordingsRepo';
import type { LocalRecording } from '../../core/recordings/types';
import type { CapturedAudio } from '../../core/sources/types';

export const MIC_SOURCE_NAME = 'Phone mic';
export const MIC_MIME_TYPE = 'audio/mp4';

export interface MicPermission {
  granted: boolean;
  canAskAgain: boolean;
}

// What micSource needs from the platform; expoMicPorts.ts is the real one and specs pass fakes.
export interface MicPorts {
  getPermission(): Promise<MicPermission>;
  requestPermission(): Promise<MicPermission>;
  // Configures the audio session, prepares the recorder and starts it.
  startRecording(): Promise<void>;
  // Pauses the recorder; resumeRecording carries on in the same file.
  pauseRecording(): Promise<void>;
  resumeRecording(): Promise<void>;
  // Stops the recorder. The uri is the file the recorder wrote.
  stopRecording(): Promise<{ uri: string; durationMs: number }>;
  // Moves a finished recording into the app's recordings folder and returns its new uri.
  storeFile(uri: string, id: string): Promise<string>;
  removeFile(uri: string): Promise<void>;
  newId(): string;
  now(): Date;
}

export class MicPermissionError extends Error {
  constructor(readonly canAskAgain: boolean) {
    super('Microphone permission was denied');
    this.name = 'MicPermissionError';
  }
}

export interface MicSource {
  // Asks for the microphone if needed, then starts. Throws MicPermissionError when denied.
  start(): Promise<void>;
  // Pauses and resumes the same recording. Both throw when not recording.
  pause(): Promise<void>;
  resume(): Promise<void>;
  // Saves the recording, adds it to the repo as queued and kicks the pipeline. A non-blank title replaces the default.
  stop(options?: { title?: string }): Promise<LocalRecording>;
  // Stops and throws the audio away.
  discard(): Promise<void>;
}

const pad = (n: number, width = 2) => String(Math.trunc(Math.abs(n))).padStart(width, '0');

// ISO 8601 in the phone's own offset, e.g. 2026-12-05T07:15:00+07:00.
export function toIsoWithOffset(date: Date): string {
  const offset = -date.getTimezoneOffset();
  const sign = offset < 0 ? '-' : '+';
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `${sign}${pad(offset / 60)}:${pad(offset % 60)}`
  );
}

export function createMicSource(
  ports: MicPorts,
  deps: { repo: RecordingsRepo; pipeline: Pipeline },
): MicSource {
  let startedAt: string | null = null;
  // A stopped recording not yet in the repo. If storing it or adding it throws, stop() can be
  // called again and picks up from here, so the audio is never lost.
  let stopped: {
    uri: string;
    durationMs: number;
    recordedAt: string;
    externalId: string;
    fileUri?: string;
  } | null = null;

  return {
    async start() {
      let permission = await ports.getPermission();
      if (!permission.granted) permission = await ports.requestPermission();
      if (!permission.granted) throw new MicPermissionError(permission.canAskAgain);
      const at = toIsoWithOffset(ports.now());
      await ports.startRecording();
      startedAt = at;
    },

    async pause() {
      if (startedAt === null) throw new Error('Not recording');
      await ports.pauseRecording();
    },

    async resume() {
      if (startedAt === null) throw new Error('Not recording');
      await ports.resumeRecording();
    },

    async stop(options) {
      if (stopped === null) {
        if (startedAt === null) throw new Error('Not recording');
        // If this throws, the recorder's partial file stays where it is and the recording is still open.
        const { uri, durationMs } = await ports.stopRecording();
        stopped = { uri, durationMs, recordedAt: startedAt, externalId: ports.newId() };
        startedAt = null;
      }
      const pending = stopped;
      pending.fileUri ??= await ports.storeFile(pending.uri, pending.externalId);
      const captured: CapturedAudio = {
        fileUri: pending.fileUri,
        mimeType: MIC_MIME_TYPE,
        recordedAt: pending.recordedAt,
        durationMs: pending.durationMs,
        sourceKind: 'mic',
        sourceName: MIC_SOURCE_NAME,
        externalId: pending.externalId,
      };
      const { recording } = await deps.repo.add({
        sourceKind: captured.sourceKind,
        sourceName: captured.sourceName,
        externalId: captured.externalId,
        title:
          options?.title?.trim() ||
          (captured.suggestedTitle ?? defaultTitle(captured.sourceName, captured.recordedAt)),
        recordedAt: captured.recordedAt,
        durationMs: captured.durationMs,
        audioUri: captured.fileUri,
        mimeType: captured.mimeType,
      });
      stopped = null;
      deps.pipeline.kick();
      return recording;
    },

    async discard() {
      if (stopped !== null) {
        const pending = stopped;
        stopped = null;
        await ports.removeFile(pending.fileUri ?? pending.uri);
        return;
      }
      if (startedAt === null) return;
      const { uri } = await ports.stopRecording();
      startedAt = null;
      await ports.removeFile(uri);
    },
  };
}
