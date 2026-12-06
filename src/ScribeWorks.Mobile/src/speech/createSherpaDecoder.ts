import { createSTT } from 'react-native-sherpa-onnx/stt';
import type { ModelFiles } from '../core/transcribe/ModelStore';
import { prepareHotwords, type HotwordFiles, type HotwordOptions } from './hotwords';
import type { Decoded, Decoder } from './types';

// Inference threads. The binding's default is 1; phones have 4 or more fast cores.
export const STT_THREADS = 4;

// The spike's starting score (SCR-4); to be tuned on a phone.
const HOTWORDS_SCORE = 1.5;

const WHISPER_ROLES = ['encoder', 'decoder', 'tokens'];
const TRANSDUCER_ROLES = ['encoder', 'decoder', 'joiner', 'tokens'];

function directoryOf(path: string): string {
  return path.slice(0, path.lastIndexOf('/'));
}

// The binding opens the model folder with plain filesystem calls (java.io.File on Android, NSFileManager on iOS), so a
// file:// URI from expo-file-system becomes a plain path here. A path that is already plain is left as it is.
function plainPath(path: string): string {
  return path.startsWith('file://') ? decodeURIComponent(path.slice('file://'.length)) : path;
}

// 'detect' is no hint; whisper's own detection then picks the language per phrase.
function whisperLanguage(language: string): string {
  return language === 'detect' ? '' : language;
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

// A sherpa-onnx offline recogniser over one model: whisper when the model has no joiner file, a nemo transducer
// (Parakeet) when it has. The binding loads a model from a directory, so the model's files must sit in one (the model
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
  language: string,
  hotwords?: HotwordSetup,
): Promise<Decoder> {
  const transducer = model.files.joiner !== undefined;
  const roles = transducer ? TRANSDUCER_ROLES : WHISPER_ROLES;
  const files = roles.map((role) => {
    const path = model.files[role];
    if (path === undefined) throw new Error(`The ${model.id} model has no ${role} file.`);
    return path;
  });
  const directory = plainPath(directoryOf(files[0]!));
  if (files.some((file) => plainPath(directoryOf(file)) !== directory))
    throw new Error(`The ${model.id} model files are not in one folder.`);

  const transducerConfig = {
    modelPath: { type: 'file' as const, path: directory },
    modelType: 'nemo_transducer' as const,
    numThreads: STT_THREADS,
  };
  const whisperConfig = {
    modelPath: { type: 'file' as const, path: directory },
    modelType: 'whisper' as const,
    numThreads: STT_THREADS,
    modelOptions: { whisper: { language: whisperLanguage(language), task: 'transcribe' as const } },
  };
  const stt = transducer
    ? await createTransducer(transducerConfig, directory, hotwords)
    : await createSTT(whisperConfig);
  // Release intent is kept apart from the destroy promise: a failed destroy can be retried, but the recogniser may be
  // half torn down, so the decoder never decodes again once release was asked for.
  let released = false;
  let destroying: Promise<void> | null = null;
  return {
    modelId: model.id,
    async decode(samples): Promise<Decoded> {
      if (released) throw new Error('The decoder was released.');
      const started = Date.now();
      const result = await stt.transcribeSamples(Array.from(samples), 16000);
      return {
        text: result.text.trim(),
        language:
          languageCode(result.lang) || (transducer && language !== 'detect' ? language : ''),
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
