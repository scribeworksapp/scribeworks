import type { ModelDownloads } from '../core/transcribe/ModelStore';
import { createSpeakerModels as createStore } from '../models/fileSpeakerModelStore';

export function createSpeakerModels(): ModelDownloads {
  return createStore();
}
