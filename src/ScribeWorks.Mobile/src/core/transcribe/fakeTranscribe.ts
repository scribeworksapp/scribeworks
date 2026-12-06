import type { ModelFiles, ModelInfo, ModelState, ModelStore } from './ModelStore';
import type { PowerPolicy } from './PowerPolicy';
import type { Transcriber } from './Transcriber';

export function createFakeTranscriber(): Transcriber {
  return {
    transcribe: async (_rec, { onSegment, onProgress }) => {
      onSegment({ startMs: 0, endMs: 1000, text: 'Fake transcript' });
      onProgress(1);
      return { language: 'en', engine: 'fake', words: 2 };
    },
  };
}

export interface FakePowerPolicy extends PowerPolicy {
  set(next: { level?: number; charging?: boolean }): void;
}

export function createFakePowerPolicy(initial = { level: 1, charging: true }): FakePowerPolicy {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get level() {
      return state.level;
    },
    get charging() {
      return state.charging;
    },
    set(next) {
      state = { ...state, ...next };
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

const fakeCatalog: ModelInfo[] = [
  { id: 'whisper-small', name: 'Whisper small', sizeLabel: '375 MB', languages: 'multi' },
  { id: 'parakeet-tdt-0.6b-int8', name: 'Parakeet TDT 0.6B', sizeLabel: '640 MB', languages: 'en' },
];

export function createFakeModelStore(): ModelStore {
  let selected = fakeCatalog[0].id;
  let language = 'detect';
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  return {
    catalog: () => fakeCatalog,
    selectedId: () => selected,
    select: async (id) => {
      selected = id;
      notify();
    },
    language: () => language,
    setLanguage: async (next) => {
      language = next;
      notify();
    },
    state: (): ModelState => ({ status: 'ready', progress: 1 }),
    ensure: async (id, onProgress): Promise<ModelFiles> => {
      onProgress(1);
      return { id, files: {} };
    },
    cancel: () => undefined,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
