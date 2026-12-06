// C-V1 to C-V7: vocabulary. Labels are pre-formatted by the server; no Date objects in the SPA.
// Mirrors src/contracts/vocabulary/*.json.
export type VocabularyList = 'mine' | 'server';
export type VocabularySource = 'typed' | 'transcript' | 'csv';
export type TermFlag = 'commonWord' | 'overridesServer' | 'spellingOnly';

export type TermRow = {
  id: string;
  writeAs: string;
  heardAs: string[];
  note: string | null;
  appliedLabel: string;
  lastAppliedLabel: string;
  addedLabel: string;
  addedByLabel: string;
  flags: TermFlag[];
  cleaningCount: number;
};

// GET /api/vocabulary?list=&q=&skip=
export type VocabularyPage = {
  list: VocabularyList;
  canEditServer: boolean;
  counts: { mine: number; server: number };
  rows: TermRow[];
  total: number;
  moreLabel: string;
};

// POST /api/vocabulary (201)
export type AddTermRequest = {
  list: VocabularyList;
  writeAs: string;
  heardAs: string[];
  note: string | null;
  source: VocabularySource;
  fromRecordingId: string | null;
  cleanUpRecordingIds: string[];
};
export type AddTermResult = { term: TermRow; cleaningCount: number; toastLabel: string };

// PUT /api/vocabulary/{id}
export type UpdateTermRequest = { writeAs: string; heardAs: string[]; note: string | null };

// GET /api/vocabulary/affected
export type Affected = { count: number; recordingIds: string[]; label: string };

// POST /api/vocabulary/reclean (202)
export type RecleanRequest = { recordingIds: string[] };
export type RecleanResult = { queued: number };

// POST /api/vocabulary/import/preview and /import
export type ImportRequest = { list: VocabularyList; csv: string };
export type ImportOutcome = 'new' | 'addsHeardAs' | 'skipped' | 'problem';
export type ImportRow = {
  rowNumber: number;
  writeAs: string;
  heardAs: string[];
  outcome: ImportOutcome;
  outcomeLabel: string;
  commonWord: boolean;
};
export type ImportPreview = { rows: ImportRow[]; summaryLabel: string; importCount: number };
export type ImportResult = { added: number; addedHeardAs: number; affected: Affected };

// GET /api/vocabulary/phone (the phone's; the SPA does not call it)
export type PhoneVocabularyRow = {
  id: string;
  writeAs: string;
  heardAs: string[];
  list: VocabularyList;
  locked: boolean;
  overridesServer: boolean;
  appliedLabel: string;
  isNew: boolean;
};
export type PhoneVocabulary = {
  stamp: string;
  hotwords: string[];
  counts: { all: number; mine: number; server: number };
  rows: PhoneVocabularyRow[];
};
