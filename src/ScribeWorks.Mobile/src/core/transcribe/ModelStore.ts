import type { LanguageList } from '../languages/list';

// The first four run on the phone through sherpa-onnx. 'openrouter' sends the audio to OpenRouter instead, and 'server' sends
// it to the person's ScribeWorks server, which sends it to the speech model an admin picked.
export type Engine =
  'whisper' | 'nemo_transducer' | 'transducer' | 'sense_voice' | 'openrouter' | 'server';

// Whether the audio leaves the phone to be transcribed.
export const isCloudEngine = (engine: Engine): boolean =>
  engine === 'openrouter' || engine === 'server';

// What a downloadable model shows in a list; the speaker models are only this.
export interface DownloadInfo {
  id: string;
  name: string;
  sizeLabel: string;
}

export interface ModelInfo extends DownloadInfo {
  // The name used in sentences ("Parakeet").
  shortName: string;
  engine: Engine;
  // The codes of the language table the model knows.
  languages: readonly string[];
  // For an 'openrouter' model: its id at OpenRouter ("openai/whisper-large-v3").
  remoteModel?: string;
  // The file set the phone downloaded, as "id@revision"; sent with a transcript (D32). Absent when not known.
  fileVersion?: string;
}

export type ModelStatus = 'missing' | 'downloading' | 'ready' | 'failed';

export interface ModelState {
  status: ModelStatus;
  // 0 to 1 while downloading.
  progress: number;
}

// Local paths of the files the engine loads.
export interface DownloadedFiles {
  id: string;
  files: Record<string, string>;
}

export interface ModelFiles extends DownloadedFiles {
  engine: Engine;
}

// Downloading, verifying and selecting models: all a model store does for the speaker models.
export interface ModelDownloads<
  I extends DownloadInfo = DownloadInfo,
  F extends DownloadedFiles = DownloadedFiles,
> {
  catalog(): I[];
  selectedId(): string;
  // Resolves once the store has read its saved choice and found the models already on the phone. Before that,
  // state() says 'missing' for every model and selectedId() is the first one.
  whenLoaded(): Promise<void>;
  select(id: string): Promise<void>;
  state(id: string): ModelState;
  ensure(id: string, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<F>;
  // Stops the download of `id`, whoever started it. The partial files stay so the next ensure() resumes them.
  cancel(id: string): void;
  subscribe(listener: () => void): () => void;
}

export interface ModelStore extends ModelDownloads<ModelInfo, ModelFiles> {
  // The recording languages, in order. The same array object until it changes.
  languages(): LanguageList;
  setLanguages(next: LanguageList): Promise<void>;
}
