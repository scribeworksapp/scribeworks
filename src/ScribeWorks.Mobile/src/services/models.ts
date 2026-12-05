import type { ModelStore } from '../core/transcribe/ModelStore';
import { createFakeModelStore } from '../core/transcribe/fakeTranscribe';

// TODO: replace with the downloading model store
export function createModels(): ModelStore {
  return createFakeModelStore();
}
