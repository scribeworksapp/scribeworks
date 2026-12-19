import { File, Paths } from 'expo-file-system';
import type { ServerTranscriptionSettingsPort } from '../core/transcription/storedServerTranscriptionSettings';

export function createFileServerTranscriptionSettingsPort(): ServerTranscriptionSettingsPort {
  const file = () => new File(`${Paths.document.uri.replace(/\/$/, '')}/server-transcription.json`);
  return {
    async load() {
      const f = file();
      if (!f.exists) return null;
      return JSON.parse(await f.text()) as Awaited<
        ReturnType<ServerTranscriptionSettingsPort['load']>
      >;
    },
    async save(value) {
      const f = file();
      if (!f.exists) f.create({ intermediates: true });
      await f.write(JSON.stringify(value));
    },
  };
}
