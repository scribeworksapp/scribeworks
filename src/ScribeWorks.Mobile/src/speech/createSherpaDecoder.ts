import { createSTT } from 'react-native-sherpa-onnx/stt';
import { languages, whisperCode } from '../core/languages/languages';
import type { Engine, ModelFiles } from '../core/transcribe/ModelStore';
import { knows } from '../core/transcribe/modelLanguages';
import { modelCatalog } from '../models/modelCatalog';
import { prepareHotwords, type HotwordFiles, type HotwordOptions } from './hotwords';
import type { Decoded, Decoder } from './types';
import { hitLimit, padWithSilence, paddedLength } from './whisperLimit';

// Inference threads. The binding's default is 1; phones have 4 or more fast cores.
export const STT_THREADS = 4;

// The spike's starting score (SCR-4); to be tuned on a phone.
const HOTWORDS_SCORE = 1.5;

// The file roles each engine loads, as the model catalog names them.
const ROLES = {
  whisper: ['encoder', 'decoder', 'tokens'],
  nemo_transducer: ['encoder', 'decoder', 'joiner', 'tokens'],
  transducer: ['encoder', 'decoder', 'joiner', 'tokens'],
  sense_voice: ['model', 'tokens'],
} as const satisfies Record<Engine, readonly string[]>;

function directoryOf(path: string): string {
  return path.slice(0, path.lastIndexOf('/'));
}

// The binding opens the model folder with plain filesystem calls (java.io.File on Android, NSFileManager on iOS), so a
// file:// URI from expo-file-system becomes a plain path here. A path that is already plain is left as it is.
function plainPath(path: string): string {
  return path.startsWith('file://') ? decodeURIComponent(path.slice('file://'.length)) : path;
}

// The engines report a language as a plain code ('th', Whisper) or as a token ('<|zh|>', SenseVoice); '' when they
// can't say. Only a code of the language table is kept: 'nospeech' and the like become ''.
const tableCodes = new Set(languages.map((language) => language.code));
function languageCode(lang: string | undefined): string {
  const code = (lang ?? '').replace(/^<\|/, '').replace(/\|>$/, '').trim();
  return tableCodes.has(code) ? code : '';
}

// What Whisper heard, in the person's terms (D15): Chinese counts as Cantonese when Cantonese is on and Chinese isn't.
function heardAs(lang: string | undefined, codes: readonly string[]): string {
  const code = languageCode(lang);
  return code === 'zh' && codes.includes('yue') && !codes.includes('zh') ? 'yue' : code;
}

async function createTransducer(
  config: Parameters<typeof createSTT>[0],
  directory: string,
  hotwords: HotwordSetup | undefined,
): Promise<{ stt: Awaited<ReturnType<typeof createSTT>>; hotwords: boolean }> {
  let options: HotwordOptions | null = null;
  if (hotwords) {
    try {
      options = await prepareHotwords(directory, hotwords.words, hotwords.files);
    } catch (error) {
      console.warn(`Hotwords skipped: ${errorKind(error)}`);
    }
  }
  if (!options) return { stt: await createSTT(config), hotwords: false };
  try {
    const stt = await createSTT({
      ...config,
      hotwordsFile: options.hotwordsFile,
      hotwordsScore: HOTWORDS_SCORE,
      modelingUnit: 'bpe',
      bpeVocab: options.bpeVocab,
    });
    return { stt, hotwords: true };
  } catch (error) {
    console.warn(`Hotwords failed, loading without: ${errorKind(error)}`);
    return { stt: await createSTT(config), hotwords: false };
  }
}

const errorKind = (error: unknown) => (error instanceof Error ? error.name : typeof error);

// A sherpa-onnx offline recogniser over one model; model.engine says which engine it is. The binding loads a model from a directory, so the model's files must sit in one (the model
// store downloads them side by side).
export interface HotwordSetup {
  // The phone's write-as words (D7). Only the transducer models (Parakeet, the Thai model) use them, and only when a bpe.vocab sits beside the model (D17).
  words: readonly string[];
  files: HotwordFiles;
}

// Hotwords never make transcription fail: when preparing them or loading the model with them throws, the decoder loads
// without. Only the kind of error is logged, never the words.
export async function createSherpaDecoder(
  model: ModelFiles,
  hotwords?: HotwordSetup,
): Promise<Decoder> {
  const files = ROLES[model.engine].map((role) => {
    const path = model.files[role];
    if (path === undefined) throw new Error(`The ${model.id} model has no ${role} file.`);
    return path;
  });
  const directory = plainPath(directoryOf(files[0]!));
  if (files.some((file) => plainPath(directoryOf(file)) !== directory))
    throw new Error(`The ${model.id} model files are not in one folder.`);

  const config = {
    modelPath: { type: 'file' as const, path: directory },
    numThreads: STT_THREADS,
  };
  let stt: Awaited<ReturnType<typeof createSTT>>;
  let usedHotwords = false;
  switch (model.engine) {
    case 'whisper':
      // Created with no hint; decode() sets the language before each phrase.
      stt = await createSTT({
        ...config,
        modelType: 'whisper',
        modelOptions: { whisper: { language: '', task: 'transcribe' } },
      });
      break;
    case 'nemo_transducer':
      ({ stt, hotwords: usedHotwords } = await createTransducer(
        { ...config, modelType: 'nemo_transducer' },
        directory,
        hotwords,
      ));
      break;
    case 'transducer':
      // The Thai model has no language to set and doesn't report one; it takes the person's vocabulary like Parakeet.
      ({ stt, hotwords: usedHotwords } = await createTransducer(
        { ...config, modelType: 'transducer' },
        directory,
        hotwords,
      ));
      break;
    case 'sense_voice':
      // This binding fixes SenseVoice's language when the engine is created, so it is created to detect (''); a
      // person's language list can't change a running engine.
      stt = await createSTT({
        ...config,
        modelType: 'sense_voice',
        modelOptions: { senseVoice: { language: '' } },
      });
      break;
  }
  // The language last given to Whisper; '' is no hint.
  let whisperSet = '';
  // Release intent is kept apart from the destroy promise: a failed destroy can be retried, but the recogniser may be
  // half torn down, so the decoder never decodes again once release was asked for.
  let released = false;
  let destroying: Promise<void> | null = null;
  const parakeetInfo = modelCatalog.find((entry) => entry.info.id === model.id)?.info;

  const assertLive = () => {
    if (released) throw new Error('The decoder was released.');
  };

  // One engine call. `hint` is a Whisper code ('' detects); it is sent only when it differs from the last one.
  async function run(samples: Float32Array, hint: string | null) {
    assertLive();
    if (hint !== null && hint !== whisperSet) {
      await stt.setConfig({ whisperLanguage: hint });
      whisperSet = hint;
      assertLive();
    }
    const result = await stt.transcribeSamples(Array.from(samples), 16000);
    assertLive();
    return {
      text: result.text.trim(),
      lang: result.lang,
      tokens: result.tokens?.length ?? 0,
      tokenTexts: result.tokens ?? [],
      tokenTimes: result.timestamps ?? [],
    };
  }

  // Whisper (K3, D1, D11): detect when no code or several are on; a phrase heard in a language that isn't on is decoded
  // again with the first code; a phrase cut at the engine's token limit is decoded once more with silence added. Never
  // more than three decodes for one phrase.
  async function decodeWhisper(samples: Float32Array, codes: readonly string[]) {
    const hintOf = (code: string | undefined) =>
      code === undefined ? '' : (whisperCode(code) ?? '');
    let hint = codes.length === 1 ? hintOf(codes[0]) : '';
    let current = await run(samples, hint);
    let language = heardAs(current.lang, codes);
    if (codes.length > 1 && !codes.includes(language)) {
      const first = hintOf(codes[0]);
      if (first !== '') {
        hint = first;
        current = await run(samples, hint);
        language = heardAs(current.lang, codes) || codes[0]!;
      }
    }
    const padded = paddedLength(samples.length);
    if (padded !== null && hitLimit(current.tokens, samples.length)) {
      // The language that was heard is the hint; with none, the one the phrase was decoded with.
      const again = await run(
        padWithSilence(samples, padded),
        (whisperCode(language) ?? '') || hint,
      );
      if (again.text.length > current.text.length) {
        current = again;
        language = heardAs(again.lang, codes) || language;
      }
    }
    return { text: current.text, language };
  }

  return {
    modelId: model.id,
    hotwords: usedHotwords,
    async decode(samples, codes): Promise<Decoded> {
      assertLive();
      const started = Date.now();
      let text: string;
      let language: string;
      // The transducers say when each token starts; C4 splits their lines by it.
      let timed: Pick<Decoded, 'tokenTexts' | 'tokenTimes'> = {};
      switch (model.engine) {
        case 'whisper':
          ({ text, language } = await decodeWhisper(samples, codes));
          break;
        case 'transducer': {
          const { tokenTexts, tokenTimes, ...result } = await run(samples, null);
          text = result.text;
          timed = { tokenTexts, tokenTimes };
          language = text === '' ? '' : 'th';
          break;
        }
        case 'sense_voice': {
          const result = await run(samples, null);
          text = result.text;
          language = languageCode(result.lang);
          break;
        }
        case 'nemo_transducer': {
          const { tokenTexts, tokenTimes, ...result } = await run(samples, null);
          text = result.text;
          timed = { tokenTexts, tokenTimes };
          // Parakeet can't say which language it heard: the one language that's on and that it knows, else none (D16).
          const known = parakeetInfo ? codes.filter((code) => knows(parakeetInfo, code)) : [];
          language = known.length === 1 ? known[0]! : '';
          break;
        }
      }
      return { text, language, ms: Date.now() - started, ...timed };
    },
    // Callers share one destroy; if it fails the next call tries again.
    release() {
      released = true;
      destroying ??= stt.destroy().catch((error: unknown) => {
        destroying = null;
        throw error;
      });
      return destroying;
    },
  };
}
