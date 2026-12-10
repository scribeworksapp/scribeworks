import type { StoredPrint } from './types';

// Where the phone keeps its owner's voice print.
export interface VoicePrintStore {
  load(): Promise<StoredPrint | null>;
  save(print: StoredPrint): Promise<void>;
  clear(): Promise<void>;
}
