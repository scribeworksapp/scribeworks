import type { Pipeline } from '../core/pipeline/Pipeline';
import type { BleLink } from '../core/plaud/BleLink';
import type { PlaudKeys } from '../core/plaud/PlaudKeys';
import { defaultTitle } from '../core/recordings/defaultTitle';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type {
  DeviceCredentials,
  DeviceInfo,
  DeviceRecordingItem,
  DeviceSettings,
  DeviceSource,
  DiscoveredDevice,
  SyncProgress,
} from '../core/sources/DeviceSource';
import { toIsoWithOffset } from '../sources/mic/micSource';
import { decryptContainer } from './container/decryptContainer';
import { PlaudProtocolError, PlaudTimeoutError } from './protocol/errors';
import { PlaudSession, type PlaudSessionOptions } from './PlaudSession';
import type { PlaudKeyStore } from './unlock/plaudKeyStore';
import { unlockDevice } from './unlock/unlockDevice';

export const PLAUD_SOURCE_NAME = 'Plaud';
export const PLAUD_MIME_TYPE = 'audio/ogg';

// Files the copy writes: the encrypted download (`.part`, resumed after a cut) and the decrypted Ogg Opus file.
export interface CopyFiles {
  uriFor(name: string, extension: 'part' | 'opus'): string;
  // 0 when the file does not exist.
  size(uri: string): Promise<number>;
  append(uri: string, bytes: Uint8Array): Promise<void>;
  read(uri: string): AsyncIterable<Uint8Array>;
  head(uri: string, length: number): Promise<Uint8Array>;
  remove(uri: string): Promise<void>;
  // The `.part` files whose name starts with the prefix.
  partFiles(prefix: string): Promise<string[]>;
}

// Per-device settings, kept by serial.
export interface DeviceSettingsStore {
  load(serial: string): Promise<DeviceSettings | null>;
  save(serial: string, settings: DeviceSettings): Promise<void>;
  remove(serial: string): Promise<void>;
  // The serials of every recorder that has settings saved, that is, every paired one.
  serials(): Promise<string[]>;
}

export interface SyncState {
  copying: boolean;
  // 0 to 1 over everything being copied in this sync.
  progress: number;
  newCount: number;
}

export interface PlaudSourceHooks {
  onForget?: () => void;
  onSettings?: () => void;
  onSync?: (state: SyncState) => void;
}

export interface PlaudSourceDeps {
  discovered: DiscoveredDevice;
  // Opens the Bluetooth link to this recorder.
  connect: () => Promise<BleLink>;
  keyStore: PlaudKeyStore;
  repo: RecordingsRepo;
  pipeline: Pick<Pipeline, 'kick'>;
  files: CopyFiles;
  settings: DeviceSettingsStore;
  unlock?: typeof unlockDevice;
  session?: PlaudSessionOptions;
  hooks?: PlaudSourceHooks;
}

export class PlaudNotUnlockedError extends Error {
  constructor() {
    super('This recorder is not unlocked yet. Sign in with the Plaud account it is paired with.');
    this.name = 'PlaudNotUnlockedError';
  }
}

// The recorder ignores a handshake that carries the wrong token, and drops an unauthenticated link after a few seconds.
export class PlaudSilentDeviceError extends PlaudProtocolError {
  constructor() {
    super(
      'The recorder did not answer. It stays silent when the account used to unlock it is not the one it is ' +
        'paired with, and it drops the connection a few seconds after connecting. Unlock it again with the right ' +
        'Plaud account and keep it close.',
    );
  }
}

// One or more recordings failed their check and were discarded; the others were copied.
export class PlaudCopyError extends PlaudProtocolError {
  constructor(
    readonly failures: { externalId: string; message: string }[],
    readonly copied: number,
  ) {
    super(
      `${failures.length} recording(s) failed their check and were discarded: ` +
        failures.map((f) => `${f.externalId} (${f.message})`).join('; '),
    );
  }
}

const OGG_MAGIC = [0x4f, 0x67, 0x67, 0x53];
const OGG_PAGE_MAX = 65_307;

// Duration of an Ogg Opus stream from the last page's granule position (48 kHz samples), read from the stream's tail.
function oggDurationMs(tail: Uint8Array): number {
  for (let at = tail.length - 27; at >= 0; at--) {
    if (!OGG_MAGIC.every((b, i) => tail[at + i] === b) || (tail[at + 5] & 0x04) === 0) continue;
    const low =
      (tail[at + 6] | (tail[at + 7] << 8) | (tail[at + 8] << 16) | (tail[at + 9] << 24)) >>> 0;
    const high =
      (tail[at + 10] | (tail[at + 11] << 8) | (tail[at + 12] << 16) | (tail[at + 13] << 24)) >>> 0;
    return Math.round(((high * 2 ** 32 + low) / 48_000) * 1000);
  }
  return 0;
}

const DEFAULT_SETTINGS: DeviceSettings = { deleteAfterCopy: false, backgroundCopy: true };

export function createPlaudSource(deps: PlaudSourceDeps): DeviceSource {
  const { discovered, keyStore, repo, pipeline, files, hooks = {} } = deps;
  const serial = discovered.id;
  const unlock = deps.unlock ?? unlockDevice;
  const protocolVersion = discovered.protocolVersion ?? 0;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  let unlocked = false;
  let settings: DeviceSettings = { ...DEFAULT_SETTINGS };
  let syncing = false;
  // A setSettings call made before the saved settings were read wins over them.
  let settingsChanged = false;

  void keyStore.get(serial).then((keys) => {
    unlocked = keys !== null;
    notify();
  });
  void deps.settings.load(serial).then((saved) => {
    if (saved && !settingsChanged) settings = { ...DEFAULT_SETTINGS, ...saved };
    notify();
  });

  async function openSession(): Promise<{ session: PlaudSession; keys: PlaudKeys }> {
    const keys = await keyStore.get(serial);
    if (!keys) throw new PlaudNotUnlockedError();
    const link = await deps.connect();
    try {
      return { session: await PlaudSession.connect(link, keys, deps.session), keys };
    } catch (error) {
      throw error instanceof PlaudTimeoutError ? new PlaudSilentDeviceError() : error;
    }
  }

  const externalIdOf = (id: number) => `${serial}:${id}`;
  const recordedAtOf = (id: number) => toIsoWithOffset(new Date(id * 1000));

  async function copiedIds(): Promise<Set<string>> {
    const rows = await repo.list({ sourceKind: 'plaud' });
    return new Set(rows.map((r) => r.externalId));
  }

  async function list(): Promise<DeviceRecordingItem[]> {
    const { session } = await openSession();
    try {
      const [recordings, copied] = await Promise.all([session.list(), copiedIds()]);
      return recordings.map((r) => ({
        externalId: externalIdOf(r.id),
        recordedAt: recordedAtOf(r.id),
        // The device's list carries the size only; the real length is set when the file is copied.
        durationMs: 0,
        sizeBytes: r.size,
        copied: copied.has(externalIdOf(r.id)),
      }));
    } finally {
      await session.close();
    }
  }

  // Decrypts the finished download into the Ogg Opus file and returns its length and duration.
  async function decryptTo(part: string, out: string, keys: PlaudKeys) {
    await files.remove(out);
    let written = 0;
    let tail: Uint8Array = new Uint8Array(0);
    for await (const piece of decryptContainer(files.read(part), keys)) {
      await files.append(out, piece);
      written += piece.length;
      const joined = new Uint8Array(tail.length + piece.length);
      joined.set(tail, 0);
      joined.set(piece, tail.length);
      tail = joined.slice(Math.max(0, joined.length - OGG_PAGE_MAX));
    }
    return { written, durationMs: oggDurationMs(tail) };
  }

  async function verified(out: string, written: number): Promise<boolean> {
    if (written === 0 || (await files.size(out)) !== written) return false;
    const head = await files.head(out, OGG_MAGIC.length);
    return OGG_MAGIC.every((b, i) => head[i] === b);
  }

  async function syncNew(
    signal: AbortSignal,
    onProgress: (p: SyncProgress) => void,
  ): Promise<{ copied: number }> {
    if (syncing) throw new Error('A copy from this recorder is already running');
    syncing = true;
    const state: SyncState = { copying: true, progress: 0, newCount: 0 };
    const report = () => hooks.onSync?.({ ...state });
    try {
      const { session, keys } = await openSession();
      try {
        const listed = await session.list();
        // Rows the repo holds, deleted ones included (a recording deleted on the phone stays deleted), are not copied.
        const held = await Promise.all(
          listed.map((r) => repo.hasExternalId('plaud', externalIdOf(r.id))),
        );
        const fresh = listed.filter((_, at) => !held[at]);
        state.newCount = fresh.length;
        report();
        const failures: { externalId: string; message: string }[] = [];
        let copied = 0;
        for (const [at, recording] of fresh.entries()) {
          if (signal.aborted) break;
          const externalId = externalIdOf(recording.id);
          const part = files.uriFor(`${serial}-${recording.id}`, 'part');
          const out = files.uriFor(`${serial}-${recording.id}`, 'opus');
          let offset = await files.size(part);
          if (offset > recording.size) {
            await files.remove(part);
            offset = 0;
          }
          const progress = (bytesDone: number) => {
            state.progress = (at + bytesDone / recording.size) / fresh.length;
            report();
            onProgress({
              index: at + 1,
              total: fresh.length,
              externalId,
              bytesDone,
              bytesTotal: recording.size,
            });
          };
          // Chunks are appended in the order they arrive. A failed append stops the later ones, so the .part file
          // never has a gap; whatever was written before a disconnect stays for the next try.
          let written = Promise.resolve();
          let received = offset;
          try {
            await session.download(
              recording.id,
              offset,
              (chunk) => {
                written = written.then(() => files.append(part, chunk));
                received += chunk.length;
                progress(received);
              },
              signal,
            );
          } finally {
            await written;
          }
          if ((await files.size(part)) !== recording.size) {
            throw new PlaudProtocolError(`The copy of ${externalId} ended short`);
          }
          let decrypted: { written: number; durationMs: number } | null = null;
          let reason = 'the saved file is not Ogg audio';
          try {
            decrypted = await decryptTo(part, out, keys);
            if (!(await verified(out, decrypted.written))) decrypted = null;
          } catch (error) {
            reason = error instanceof Error ? error.message : String(error);
          }
          if (!decrypted) {
            await files.remove(out);
            await files.remove(part);
            failures.push({ externalId, message: reason });
            continue;
          }
          const recordedAt = recordedAtOf(recording.id);
          const { recording: row, created } = await repo.add({
            sourceKind: 'plaud',
            sourceName: PLAUD_SOURCE_NAME,
            externalId,
            title: defaultTitle(PLAUD_SOURCE_NAME, recordedAt),
            recordedAt,
            durationMs: decrypted.durationMs,
            audioUri: null,
            mimeType: PLAUD_MIME_TYPE,
            stage: 'copying',
          });
          if (!created) {
            await files.remove(out);
            await files.remove(part);
            continue;
          }
          await repo.update(row.id, { audioUri: out, stage: 'queued' });
          await files.remove(part);
          copied += 1;
          pipeline.kick();
          if (settings.deleteAfterCopy) await session.delete(recording.id);
        }
        if (failures.length > 0) throw new PlaudCopyError(failures, copied);
        return { copied };
      } finally {
        await session.close();
      }
    } finally {
      syncing = false;
      state.copying = false;
      state.progress = 0;
      report();
    }
  }

  return {
    kind: 'plaud',
    id: serial,
    name: discovered.name,
    protocolVersion,
    supported: protocolVersion < 30,
    get unlocked() {
      return unlocked;
    },
    // TODO: fill battery, storage and firmware once PlaudSession reads them from the recorder; until then each stays
    // undefined rather than guessed.
    info: async (): Promise<DeviceInfo> => ({}),
    unlock: async (credentials: DeviceCredentials) => {
      await unlock(serial, credentials, { store: keyStore });
      unlocked = true;
      // Saving the settings is what records this recorder as paired across launches.
      await deps.settings.save(serial, settings);
      notify();
      hooks.onSettings?.();
    },
    list,
    syncNew,
    settings: () => settings,
    setSettings: async (patch) => {
      settingsChanged = true;
      settings = { ...settings, ...patch };
      await deps.settings.save(serial, settings);
      notify();
      hooks.onSettings?.();
    },
    forget: async () => {
      await keyStore.remove(serial);
      await deps.settings.remove(serial);
      for (const part of await files.partFiles(`${serial}-`)) await files.remove(part);
      unlocked = false;
      settings = { ...DEFAULT_SETTINGS };
      notify();
      hooks.onForget?.();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
