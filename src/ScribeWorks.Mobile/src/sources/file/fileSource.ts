import type { CapturedAudio } from '../../core/sources/types';

// How much of a file is hashed for its externalId (the rest is covered by the size).
export const FINGERPRINT_BYTES = 1024 * 1024;

export const FILE_SOURCE_NAME = 'File';

export interface PickedFile {
  uri: string;
  name: string;
  mimeType?: string | null;
}

export interface StoredCopy {
  uri: string;
  size: number;
  // Milliseconds since epoch, when the platform knows it.
  modifiedAtMs: number | null;
}

// The platform edges of the file source: the document picker, app storage and the audio player.
export interface FilePorts {
  // Resolves to null when the person cancels.
  pick(): Promise<PickedFile | null>;
  copyIntoStorage(file: PickedFile): Promise<StoredCopy>;
  readHead(uri: string, length: number): Promise<Uint8Array>;
  durationMs(uri: string): Promise<number>;
  remove(uri: string): Promise<void>;
  // SHA-256 as lowercase hex. A port because @noble/hashes is ESM only, which screen specs under Jest cannot import.
  sha256Hex(bytes: Uint8Array): Promise<string>;
}

export type UnreadableAudioReason = 'not_audio' | 'unreadable';

// Thrown for a file that is not audio or cannot be read; the message is safe to show a person.
export class UnreadableAudioError extends Error {
  constructor(
    readonly reason: UnreadableAudioReason,
    readonly fileName: string,
  ) {
    super(
      reason === 'not_audio'
        ? `${fileName} is not an audio file.`
        : `${fileName} could not be read as audio.`,
    );
    this.name = 'UnreadableAudioError';
  }
}

export interface FileSource {
  // The picker flow: null when cancelled, otherwise the copied, measured file.
  pick(): Promise<CapturedAudio | null>;
  // A file that is already on the phone (the share sheet hands one over).
  fromFile(file: PickedFile): Promise<CapturedAudio>;
  // Removes the copy of a file that was not added.
  discard(audio: CapturedAudio): Promise<void>;
}

const acceptedNonAudioTypes = ['application/ogg', 'application/octet-stream'];
const mimeByExtension: Record<string, string> = {
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  oga: 'audio/ogg',
  flac: 'audio/flac',
};

function mimeFor(file: PickedFile): string {
  const declared = file.mimeType?.toLowerCase();
  if (declared && declared.startsWith('audio/')) return declared;
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  const guessed = mimeByExtension[extension];
  if (declared && !acceptedNonAudioTypes.includes(declared) && !guessed) {
    throw new UnreadableAudioError('not_audio', file.name);
  }
  if (!guessed) throw new UnreadableAudioError('not_audio', file.name);
  return guessed;
}

// ISO 8601 with the phone's UTC offset, which is what C6 CapturedAudio.recordedAt carries.
export function isoWithOffset(date: Date): string {
  const pad = (n: number, width = 2) => String(Math.abs(n)).padStart(width, '0');
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `${sign}${pad(Math.floor(Math.abs(offsetMin) / 60))}:${pad(Math.abs(offsetMin) % 60)}`
  );
}

// SHA-256 of the first 1 MB, then the size: the same file twice has the same id, whatever it is called.
export async function fileExternalId(
  ports: FilePorts,
  head: Uint8Array,
  size: number,
): Promise<string> {
  return `${await ports.sha256Hex(head)}:${size}`;
}

export function createFileSource(ports: FilePorts, now: () => Date = () => new Date()): FileSource {
  async function fromFile(file: PickedFile): Promise<CapturedAudio> {
    const mimeType = mimeFor(file);
    let copy: StoredCopy;
    try {
      copy = await ports.copyIntoStorage(file);
    } catch {
      throw new UnreadableAudioError('unreadable', file.name);
    }
    try {
      const [head, durationMs] = await Promise.all([
        ports.readHead(copy.uri, FINGERPRINT_BYTES),
        ports.durationMs(copy.uri),
      ]);
      if (copy.size <= 0 || !Number.isFinite(durationMs) || durationMs <= 0) {
        throw new UnreadableAudioError('unreadable', file.name);
      }
      return {
        fileUri: copy.uri,
        mimeType,
        recordedAt: isoWithOffset(copy.modifiedAtMs === null ? now() : new Date(copy.modifiedAtMs)),
        durationMs: Math.round(durationMs),
        sourceKind: 'file',
        sourceName: FILE_SOURCE_NAME,
        externalId: await fileExternalId(ports, head, copy.size),
        suggestedTitle: file.name.replace(/\.[^.]+$/, ''),
      };
    } catch (error) {
      await ports.remove(copy.uri).catch(() => undefined);
      throw error instanceof UnreadableAudioError
        ? error
        : new UnreadableAudioError('unreadable', file.name);
    }
  }

  return {
    pick: async () => {
      const picked = await ports.pick();
      return picked ? fromFile(picked) : null;
    },
    fromFile,
    discard: (audio) => ports.remove(audio.fileUri),
  };
}
