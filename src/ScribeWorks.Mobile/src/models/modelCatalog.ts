import { languages } from '../core/languages/languages';
import type { DownloadInfo, ModelInfo } from '../core/transcribe/ModelStore';

export interface CatalogFile {
  // The key the engine loads the file by (DownloadedFiles.files).
  role: string;
  name: string;
  url: string;
  bytes: number;
  sha256: string;
}

export interface CatalogEntry<I extends DownloadInfo> {
  info: I;
  files: CatalogFile[];
}

export type CatalogModel = CatalogEntry<ModelInfo>;

const whisperBase =
  'https://huggingface.co/csukuangfj/sherpa-onnx-whisper-small/resolve/8f3c18b358db4d1f2fc1eae49d75cd20989e4309';
const parakeetBase =
  'https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/resolve/ed5d745623472f97cfc2e6c2916ee248798fc5a8';

const gigaspeechBase =
  'https://huggingface.co/yfyeung/icefall-asr-gigaspeech2-th-zipformer-2024-06-20/resolve/e33c75c3e75fd0830acec75bc41f4e5d711bbec9';
const senseVoiceBase =
  'https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/2365baeacb507f821a0c8120fcee3d484dba7a07';

const totalBytes = (files: CatalogFile[]) => files.reduce((sum, file) => sum + file.bytes, 0);
const sizeLabel = (files: CatalogFile[]) => `${Math.round(totalBytes(files) / 1e6)} MB`;

const whisperFiles: CatalogFile[] = [
  {
    role: 'encoder',
    name: 'small-encoder.int8.onnx',
    url: `${whisperBase}/small-encoder.int8.onnx`,
    bytes: 112442483,
    sha256: '4cbe7b22fa9026b843b60a68640c747de05bafb1a11b57edc0e66c232d9f33a9',
  },
  {
    role: 'decoder',
    name: 'small-decoder.int8.onnx',
    url: `${whisperBase}/small-decoder.int8.onnx`,
    bytes: 262226114,
    sha256: 'acad50b5c782696e91b55914cc5ab4f756f1532f76e22aa6fc615f39fb69a8ee',
  },
  {
    role: 'tokens',
    name: 'small-tokens.txt',
    url: `${whisperBase}/small-tokens.txt`,
    bytes: 816730,
    sha256: 'b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126',
  },
];

const parakeetFiles: CatalogFile[] = [
  {
    role: 'encoder',
    name: 'encoder.int8.onnx',
    url: `${parakeetBase}/encoder.int8.onnx`,
    bytes: 652282294,
    sha256: '1afbe69c1ffdabee94755f42e4daf1d93549131a3da11356bda84fcef0f2c479',
  },
  {
    role: 'decoder',
    name: 'decoder.int8.onnx',
    url: `${parakeetBase}/decoder.int8.onnx`,
    bytes: 11845274,
    sha256: '0222a86147299d4dee90edf95b6d13827edb42ad8b7c9cf0b2582f030937c0b5',
  },
  {
    role: 'joiner',
    name: 'joiner.int8.onnx',
    url: `${parakeetBase}/joiner.int8.onnx`,
    bytes: 6355277,
    sha256: 'cbd02f3696e9944970111fb439d9c3fd365a80374565f13f2b9c7007d253fc98',
  },
  {
    role: 'tokens',
    name: 'tokens.txt',
    url: `${parakeetBase}/tokens.txt`,
    bytes: 93939,
    sha256: 'd58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d',
  },
];

const gigaspeechFiles: CatalogFile[] = [
  {
    role: 'encoder',
    name: 'encoder.int8.onnx',
    url: `${gigaspeechBase}/exp/encoder-epoch-12-avg-5.int8.onnx`,
    bytes: 154671320,
    sha256: '9ceb14519103b854bafb41b952ac0aaedc037825c9d5aa991a8849f93d8cfc7d',
  },
  {
    role: 'decoder',
    name: 'decoder.int8.onnx',
    url: `${gigaspeechBase}/exp/decoder-epoch-12-avg-5.int8.onnx`,
    bytes: 1308690,
    sha256: '08c81d3be3d55c5b54094267785ca90ceb397d76c79c68250c63f136a088a187',
  },
  {
    role: 'joiner',
    name: 'joiner.int8.onnx',
    url: `${gigaspeechBase}/exp/joiner-epoch-12-avg-5.int8.onnx`,
    bytes: 1033417,
    sha256: '6ee983924b39ed7d5a57a57963daeaaeafcfc2095f0eae5bb0446fbba34842cf',
  },
  {
    role: 'tokens',
    name: 'tokens.txt',
    url: `${gigaspeechBase}/data/lang_bpe_2000/tokens.txt`,
    bytes: 39142,
    sha256: 'dd5fc99e7251a7dff28d459d812607c6dd4a3acfd248bdd8d869a5c251fc44f5',
  },
  {
    role: 'bpe',
    name: 'bpe.vocab',
    url: `${gigaspeechBase}/data/lang_bpe_2000/unigram_2000.vocab`,
    bytes: 47990,
    sha256: 'bfbd50d49a7c0aa3b0d12bc4934b3488f45f724c979612635aadae69c538695d',
  },
];

const senseVoiceFiles: CatalogFile[] = [
  {
    role: 'model',
    name: 'model.int8.onnx',
    url: `${senseVoiceBase}/model.int8.onnx`,
    bytes: 239233841,
    sha256: 'c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51',
  },
  {
    role: 'tokens',
    name: 'tokens.txt',
    url: `${senseVoiceBase}/tokens.txt`,
    bytes: 315894,
    sha256: 'f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc',
  },
];

// The codes of the language table Parakeet v3 knows (D14, D17).
const parakeetLanguages = [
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
];

// Whisper small is the default. Whisper knows every language of the table; Cantonese is heard as Chinese (D15).
export const modelCatalog: CatalogModel[] = [
  {
    info: {
      id: 'whisper-small',
      name: 'Whisper small',
      shortName: 'Whisper small',
      sizeLabel: sizeLabel(whisperFiles),
      engine: 'whisper',
      languages: languages.map((language) => language.code),
    },
    files: whisperFiles,
  },
  {
    info: {
      id: 'parakeet-tdt-0.6b-int8',
      name: 'Parakeet TDT 0.6B',
      shortName: 'Parakeet',
      sizeLabel: sizeLabel(parakeetFiles),
      engine: 'nemo_transducer',
      languages: parakeetLanguages,
    },
    files: parakeetFiles,
  },
  {
    info: {
      id: 'gigaspeech2-thai',
      name: 'GigaSpeech 2 Thai',
      shortName: 'GigaSpeech 2 Thai',
      sizeLabel: sizeLabel(gigaspeechFiles),
      engine: 'transducer',
      languages: ['th'],
    },
    files: gigaspeechFiles,
  },
  {
    info: {
      id: 'sense-voice-small',
      name: 'SenseVoice Small',
      shortName: 'SenseVoice',
      sizeLabel: sizeLabel(senseVoiceFiles),
      engine: 'sense_voice',
      languages: ['zh', 'en', 'ja', 'ko', 'yue'],
    },
    files: senseVoiceFiles,
  },
];

export const defaultModelId = modelCatalog[0].info.id;

// 'detect' first, then the languages the language picker offers for Whisper.
export const whisperLanguages: { code: string; name: string }[] = [
  { code: 'detect', name: 'Detect' },
  { code: 'en', name: 'English' },
  { code: 'th', name: 'Thai' },
  { code: 'es', name: 'Spanish' },
  { code: 'fr', name: 'French' },
  { code: 'de', name: 'German' },
  { code: 'it', name: 'Italian' },
  { code: 'pt', name: 'Portuguese' },
  { code: 'nl', name: 'Dutch' },
  { code: 'ru', name: 'Russian' },
  { code: 'ja', name: 'Japanese' },
  { code: 'ko', name: 'Korean' },
  { code: 'zh', name: 'Chinese' },
  { code: 'hi', name: 'Hindi' },
  { code: 'id', name: 'Indonesian' },
  { code: 'vi', name: 'Vietnamese' },
];
