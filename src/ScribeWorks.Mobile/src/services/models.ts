import type { ModelStore } from '../core/transcribe/ModelStore';
import { createFileModelStore } from '../models/fileModelStore';

export function createModels(): ModelStore {
  return createFileModelStore();
}
