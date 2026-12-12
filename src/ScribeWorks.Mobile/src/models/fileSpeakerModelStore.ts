import { Paths } from 'expo-file-system';
import type { ModelDownloads } from '../core/transcribe/ModelStore';
import { createSpeakerModelStore } from './createModelStore';
import { downloads, fileSettings, files } from './fileModelStore';
import { speakerModelCatalog } from './speakerModelCatalog';

// C8: the diarization models on expo-file-system, in their own folder with their own settings file.
export function createSpeakerModels(): ModelDownloads {
  const root = `${Paths.document.uri.replace(/\/$/, '')}/speaker-models`;
  return createSpeakerModelStore({
    catalog: speakerModelCatalog,
    root,
    files,
    downloads,
    settings: fileSettings(`${root}/settings.json`),
  });
}
