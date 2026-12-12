import { languages } from '../languages/languages';
import { defaultLanguage, type LanguageList } from '../languages/list';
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
  {
    id: 'whisper-small',
    name: 'Whisper small',
    shortName: 'Whisper small',
    sizeLabel: '375 MB',
    engine: 'whisper',
    languages: languages.map((language) => language.code),
  },
  {
    id: 'parakeet-tdt-0.6b-int8',
    name: 'Parakeet TDT 0.6B',
    shortName: 'Parakeet',
    sizeLabel: '640 MB',
    engine: 'nemo_transducer',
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
  {
    id: 'gigaspeech2-thai',
    name: 'GigaSpeech 2 Thai',
    shortName: 'GigaSpeech 2 Thai',
    sizeLabel: '197 MB',
    engine: 'transducer',
    languages: ['th'],
  },
  {
    id: 'sense-voice-small',
    name: 'SenseVoice Small',
    shortName: 'SenseVoice',
    sizeLabel: '240 MB',
    engine: 'sense_voice',
    languages: ['zh', 'en', 'ja', 'ko', 'yue'],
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
    select: async (id) => {
      selected = id;
      notify();
    },
    languages: () => list,
    setLanguages: setList,
    // TODO: remove when the screens read the list.
    language: () => defaultLanguage(list) ?? 'detect',
    setLanguage: async (code) => {
      if (code === 'detect') return setList(list.map((item) => ({ ...item, on: false })));
      const next = list.map((item) => ({ ...item, on: item.code === code }));
      return setList(
        next.some((item) => item.code === code) ? next : [...next, { code, on: true }],
      );
    },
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
