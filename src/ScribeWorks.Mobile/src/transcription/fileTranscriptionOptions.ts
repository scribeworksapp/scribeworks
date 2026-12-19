import { File, Paths } from 'expo-file-system';
import type { TranscriptionOptionsPort } from '../core/transcription/TranscriptionOptionsStore';

export function createFileTranscriptionOptionsPort(): TranscriptionOptionsPort {
  const file = () =>
    new File(`${Paths.document.uri.replace(/\/$/, '')}/server-transcription-options.json`);
  return {
    async load() {
      const f = file();
      if (!f.exists) return null;
      return JSON.parse(await f.text()) as Awaited<ReturnType<TranscriptionOptionsPort['load']>>;
    },
    async save(saved) {
      const f = file();
      if (!f.exists) f.create({ intermediates: true });
      await f.write(JSON.stringify(saved));
    },
  };
}
