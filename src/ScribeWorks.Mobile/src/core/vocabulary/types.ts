import type { OrUnknown } from '../compat/known';
// SCR-4 vocabulary contracts as the phone reads them (C-V2, C-V3, C-V7). The goldens are in src/contracts/vocabulary/.
export const vocabularyLists = ['mine', 'server'] as const;
export type VocabularyList = (typeof vocabularyLists)[number];
export const vocabularyTermSources = ['typed', 'transcript', 'csv'] as const;
export type VocabularyTermSource = (typeof vocabularyTermSources)[number];

// One row of the phone's vocabulary list (C-V7).
export interface PhoneVocabularyRow {
  id: string;
  writeAs: string;
  heardAs: string[];
  note: string | null;
  list: OrUnknown<VocabularyList>;
  locked: boolean;
  overridesServer: boolean;
  appliedLabel: string;
  isNew: boolean;
}

// C-V7: GET /api/vocabulary/phone. `stamp` changes whenever the merged list does.
export interface PhoneVocabularyView {
  stamp: string;
  hotwords: string[];
  counts: { all: number; mine: number; server: number };
  rows: PhoneVocabularyRow[];
}

// What the phone keeps between runs: the server's view plus when the phone last synced it (its own clock).
export interface StoredVocabulary extends PhoneVocabularyView {
  syncedAt: string;
}

// C-V2: POST /api/vocabulary. The phone adds to its own list.
export interface AddTermRequest {
  list: VocabularyList;
  writeAs: string;
  heardAs: string[];
  note: string | null;
  source: VocabularyTermSource;
  fromRecordingId: string | null;
  cleanUpRecordingIds: string[];
}

export const termFlags = ['commonWord', 'overridesServer', 'spellingOnly'] as const;
export type TermFlag = (typeof termFlags)[number];

// C-V2 TermRowView, as the add and update calls answer it.
export interface TermRowView {
  id: string;
  writeAs: string;
  heardAs: string[];
  note: string | null;
  appliedLabel: string;
  lastAppliedLabel: string;
  addedLabel: string;
  addedByLabel: string;
  flags: OrUnknown<TermFlag>[];
  cleaningCount: number;
}

export interface AddTermResult {
  term: TermRowView;
  cleaningCount: number;
  toastLabel: string;
}

// C-V2: PUT /api/vocabulary/{id}.
export interface UpdateTermRequest {
  writeAs: string;
  heardAs: string[];
  note: string | null;
}

// C-V3: GET /api/vocabulary/affected.
export interface AffectedView {
  count: number;
  recordingIds: string[];
  label: string;
}
