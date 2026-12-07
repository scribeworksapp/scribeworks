import type { ModelStore } from '../core/transcribe/ModelStore';
import { createSpeakerModels as createStore } from '../models/fileSpeakerModelStore';

export function createSpeakerModels(): ModelStore {
  return createStore();
}
