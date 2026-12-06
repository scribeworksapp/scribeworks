export interface ModelInfo {
  id: string;
  name: string;
  sizeLabel: string;
  languages: 'multi' | 'en';
}

export type ModelStatus = 'missing' | 'downloading' | 'ready' | 'failed';

export interface ModelState {
  status: ModelStatus;
  // 0 to 1 while downloading.
  progress: number;
}

// Local paths of the files the engine loads.
export interface ModelFiles {
  id: string;
  files: Record<string, string>;
}

export interface ModelStore {
  catalog(): ModelInfo[];
  selectedId(): string;
  select(id: string): Promise<void>;
  // 'detect' or a language code.
  language(): string;
  setLanguage(language: string): Promise<void>;
  state(id: string): ModelState;
  ensure(
    id: string,
    onProgress: (fraction: number) => void,
    signal: AbortSignal,
  ): Promise<ModelFiles>;
  // Stops the download of `id`, whoever started it. The partial files stay so the next ensure() resumes them.
  cancel(id: string): void;
  subscribe(listener: () => void): () => void;
}
