import { Paths } from 'expo-file-system';
import type { ModelStore } from '../core/transcribe/ModelStore';
import { createModelStore } from './createModelStore';
import { downloads, fileSettings, files } from './fileModelStore';
import { speakerModelCatalog } from './speakerModelCatalog';

// C8: the diarization models on expo-file-system, in their own folder with their own settings file.
export function createSpeakerModels(): ModelStore {
  const root = `${Paths.document.uri.replace(/\/$/, '')}/speaker-models`;
  return createModelStore({
    catalog: speakerModelCatalog,
    root,
    files,
    downloads,
    settings: fileSettings(`${root}/settings.json`),
  });
}
