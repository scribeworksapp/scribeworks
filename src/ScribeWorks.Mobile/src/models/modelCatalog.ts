import type { ModelInfo } from '../core/transcribe/ModelStore';

export interface CatalogFile {
  // The key the engine loads the file by (ModelFiles.files).
  role: string;
  name: string;
  url: string;
  bytes: number;
  sha256: string;
}

export interface CatalogModel {
  info: ModelInfo;
  files: CatalogFile[];
}

const whisperBase =
  'https://huggingface.co/csukuangfj/sherpa-onnx-whisper-small/resolve/8f3c18b358db4d1f2fc1eae49d75cd20989e4309';
const parakeetBase =
  'https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/resolve/ed5d745623472f97cfc2e6c2916ee248798fc5a8';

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

// D17: Whisper small is the default; Parakeet is English only and faster.
export const modelCatalog: CatalogModel[] = [
  {
    info: {
      id: 'whisper-small',
      name: 'Whisper small',
      sizeLabel: sizeLabel(whisperFiles),
      languages: 'multi',
    },
    files: whisperFiles,
  },
  {
    info: {
      id: 'parakeet-tdt-0.6b-int8',
      name: 'Parakeet TDT 0.6B',
      sizeLabel: sizeLabel(parakeetFiles),
      languages: 'en',
    },
    files: parakeetFiles,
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
