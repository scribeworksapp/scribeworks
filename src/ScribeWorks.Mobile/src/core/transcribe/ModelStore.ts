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
  subscribe(listener: () => void): () => void;
}
