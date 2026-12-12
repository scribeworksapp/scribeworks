import { createSTT } from 'react-native-sherpa-onnx/stt';
import { whisperCode } from '../core/languages/languages';
import type { Engine, ModelFiles } from '../core/transcribe/ModelStore';
import { prepareHotwords, type HotwordFiles, type HotwordOptions } from './hotwords';
import type { Decoded, Decoder } from './types';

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

// Whisper reports a language as its token ('<|en|>'); other engines as a plain code.
function languageCode(lang: string | undefined): string {
  return (lang ?? '').replace(/^<\|/, '').replace(/\|>$/, '').trim();
}

async function createTransducer(
  config: Parameters<typeof createSTT>[0],
  directory: string,
  hotwords: HotwordSetup | undefined,
) {
  let options: HotwordOptions | null = null;
  if (hotwords) {
    try {
      options = await prepareHotwords(directory, hotwords.words, hotwords.files);
    } catch (error) {
      console.warn(`Hotwords skipped: ${errorKind(error)}`);
    }
  }
  if (!options) return createSTT(config);
  try {
    return await createSTT({
      ...config,
      hotwordsFile: options.hotwordsFile,
      hotwordsScore: HOTWORDS_SCORE,
      modelingUnit: 'bpe',
      bpeVocab: options.bpeVocab,
    });
  } catch (error) {
    console.warn(`Hotwords failed, loading without: ${errorKind(error)}`);
    return createSTT(config);
  }
}

const errorKind = (error: unknown) => (error instanceof Error ? error.name : typeof error);

// A sherpa-onnx offline recogniser over one model; model.engine says which engine it is. The binding loads a model from a directory, so the model's files must sit in one (the model
// store downloads them side by side).
export interface HotwordSetup {
  // The phone's write-as words (D7). Only a transducer uses them, and only when a bpe.vocab sits beside the model (D17).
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
  let stt;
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
      stt = await createTransducer(
        { ...config, modelType: 'nemo_transducer' },
        directory,
        hotwords,
      );
      break;
    case 'transducer':
      // TODO: hotwords and the language rules of the Thai model.
      stt = await createSTT({ ...config, modelType: 'transducer' });
      break;
    case 'sense_voice':
      // TODO: the language hint and the language it heard.
      stt = await createSTT({ ...config, modelType: 'sense_voice' });
      break;
  }
  // The language last given to Whisper; '' is no hint.
  let whisperSet = '';
  // Release intent is kept apart from the destroy promise: a failed destroy can be retried, but the recogniser may be
  // half torn down, so the decoder never decodes again once release was asked for.
  let released = false;
  let destroying: Promise<void> | null = null;
  return {
    modelId: model.id,
    async decode(samples, codes): Promise<Decoded> {
      if (released) throw new Error('The decoder was released.');
      if (model.engine === 'whisper') {
        // One code is the hint; none or several is detection (D1). A code Whisper doesn't have is no hint.
        const want = codes.length === 1 ? (whisperCode(codes[0]!) ?? '') : '';
        if (want !== whisperSet) {
          await stt.setConfig({ whisperLanguage: want });
          whisperSet = want;
        }
      }
      const started = Date.now();
      const result = await stt.transcribeSamples(Array.from(samples), 16000);
      return {
        text: result.text.trim(),
        // TODO: the per-engine language rules of K3 (zh as yue, th always, the known code for Parakeet).
        language:
          languageCode(result.lang) ||
          (model.engine !== 'whisper' && codes.length === 1 ? codes[0]! : ''),
        ms: Date.now() - started,
      };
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
