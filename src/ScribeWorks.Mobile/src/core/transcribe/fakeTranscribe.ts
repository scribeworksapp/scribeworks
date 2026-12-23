import { languages } from '../languages/languages';
import type { LanguageList } from '../languages/list';
import type { ModelFiles, ModelInfo, ModelState, ModelStore } from './ModelStore';
import type { PowerPolicy } from './PowerPolicy';
import type { Transcriber } from './Transcriber';

export function createFakeTranscriber(): Transcriber {
  return {
    transcribe: async (_rec, { onSegment, onProgress }) => {
      onSegment({ startMs: 0, endMs: 1000, text: 'Fake transcript' });
      onProgress(1);
      return { language: 'en', engine: 'fake', words: 2, decodeMs: 0, vocabularyHints: false };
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
    refresh: async () => undefined,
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
  {
    id: 'whisper-small',
    fileVersion: 'whisper-small@8f3c18b',
    name: 'Whisper small',
    shortName: 'Whisper small',
    sizeLabel: '375 MB',
    engine: 'whisper',
    languages: languages.map((language) => language.code),
  },
  {
    id: 'gigaspeech2-thai',
    name: 'GigaSpeech 2 Thai',
    shortName: 'GigaSpeech 2 Thai',
    sizeLabel: '157 MB',
    engine: 'transducer',
    whileRecording: true,
    languages: ['th'],
  },
  {
    id: 'sense-voice-small',
    name: 'SenseVoice Small',
    shortName: 'SenseVoice',
    sizeLabel: '240 MB',
    engine: 'sense_voice',
    whileRecording: true,
    languages: ['zh', 'en', 'ja', 'ko', 'yue'],
  },
  {
    id: 'parakeet-tdt-0.6b-int8',
    name: 'Parakeet TDT 0.6B',
    shortName: 'Parakeet',
    sizeLabel: '671 MB',
    engine: 'nemo_transducer',
    whileRecording: true,
    languages: [
      'bg',
      'hr',
      'cs',
      'da',
      'nl',
      'en',
      'et',
      'fi',
      'fr',
      'de',
      'el',
      'hu',
      'it',
      'lv',
      'lt',
      'mt',
      'pl',
      'pt',
      'ro',
      'ru',
      'sk',
      'sl',
      'es',
      'sv',
      'uk',
    ],
  },
];

export function createFakeModelStore(): ModelStore {
  let selected = fakeCatalog[0].id;
  let list: LanguageList = [];
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  const setList = async (next: LanguageList) => {
    if (next === list) return;
    list = next;
    notify();
  };
  return {
    catalog: () => fakeCatalog,
    selectedId: () => selected,
    whenLoaded: async () => undefined,
    select: async (id) => {
      selected = id;
      notify();
    },
    languages: () => list,
    setLanguages: setList,
    state: (): ModelState => ({ status: 'ready', progress: 1 }),
    ensure: async (id, onProgress): Promise<ModelFiles> => {
      onProgress(1);
      const engine = fakeCatalog.find((model) => model.id === id)?.engine ?? 'whisper';
      return { id, engine, files: {} };
    },
    cancel: () => undefined,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
