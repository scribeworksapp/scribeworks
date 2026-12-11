import type { VoicePrintStore } from '../core/voice/VoicePrintStore';
import { decodePrint, encodePrint } from '../core/voice/printCodec';
import type { StoredPrint } from '../core/voice/types';
import type { SecureOptions, SyncSecureStore } from '../session/secureSessionStore';
import type { VoicePrintMarker } from './voicePrintMarker';

export const VOICE_PRINT_KEY = 'scribeworks.voicePrint';

// The stored item: the StoredPrint with the print as base64 of little-endian float32, which keeps it small.
type StoredItem = Omit<StoredPrint, 'print'> & { print: string };

function parse(raw: string): StoredPrint | null {
  try {
    const v = JSON.parse(raw) as Partial<StoredItem> | null;
    if (!v || typeof v.print !== 'string' || typeof v.version !== 'string') return null;
    if (typeof v.modelSha !== 'string' || typeof v.syncedAt !== 'string') return null;
    if (typeof v.dim !== 'number' || typeof v.matchAt !== 'number') return null;
    if (typeof v.marginAt !== 'number') return null;
    return { ...(v as StoredItem), print: decodePrint(v.print) };
  } catch {
    return null;
  }
}

// The owner's voice print in secure storage (SCR-1027 D12). Every access passes `options`, so a locked phone's sync can
// still read it (iOS keychain class, which also keeps it out of cloud backups; Android ignores it). The marker (D37)
// ends a print left in the iOS Keychain by an earlier install: on the first load of a launch, a print with no marker is
// deleted.
export function createSecureVoicePrintStore(
  secure: SyncSecureStore,
  options: SecureOptions,
  marker: VoicePrintMarker,
): VoicePrintStore {
  let markerChecked = false;

  return {
    async load() {
      let raw: string | null;
      try {
        raw = secure.getItem(VOICE_PRINT_KEY, options);
      } catch {
        // A locked keychain throws: not loaded yet, not gone. The next load() reads again.
        return null;
      }
      if (!raw) return null;
      const print = parse(raw);
      if (!print) {
        await secure.deleteItemAsync(VOICE_PRINT_KEY, options);
        return null;
      }
      if (!markerChecked) {
        markerChecked = true;
        if (!(await marker.exists())) {
          await secure.deleteItemAsync(VOICE_PRINT_KEY, options);
          return null;
        }
      }
      return print;
    },
    async save(print) {
      const item: StoredItem = { ...print, print: encodePrint(print.print) };
      // No delete first: a crash between delete and set would lose the print.
      secure.setItem(VOICE_PRINT_KEY, JSON.stringify(item), options);
      await marker.write();
      // This install wrote the print, so there is nothing left to check.
      markerChecked = true;
    },
    async clear() {
      await secure.deleteItemAsync(VOICE_PRINT_KEY, options);
      await marker.remove();
    },
  };
}
