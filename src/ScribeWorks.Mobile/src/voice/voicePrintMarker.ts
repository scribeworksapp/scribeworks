import { File, Paths } from 'expo-file-system';

// A 'print installed' marker kept beside the app's files. The iOS Keychain keeps a voice print after the app is
// removed, but the document folder goes with it, so a print with no marker belongs to an earlier install.
export interface VoicePrintMarker {
  exists(): Promise<boolean>;
  write(): Promise<void>;
  remove(): Promise<void>;
}

export function createFileVoicePrintMarker(): VoicePrintMarker {
  const file = () => new File(`${Paths.document.uri.replace(/\/$/, '')}/voice-print-installed`);
  return {
    async exists() {
      return file().exists;
    },
    async write() {
      const f = file();
      if (!f.exists) f.create({ intermediates: true });
    },
    async remove() {
      const f = file();
      if (f.exists) f.delete();
    },
  };
}
