// C2 of SCR-1425: the admin's Corrections page. Mirrors src/contracts/admin-corrections/*.json.
// No recording titles or ids (D26).
export type CorrectionTotals = {
  total: number;
  misheard: number;
  cleanup: number;
  formatting: number;
  rewrite: number;
  misheardLabel: string;
  cleanupLabel: string;
  formattingLabel: string;
  rewriteLabel: string;
};

export type HeardAs = { text: string; times: number };

export type CorrectedWord = {
  writeAs: string;
  heardAs: HeardAs[];
  times: number;
  recordings: number;
  inServerVocabulary: boolean;
};

export type ModelFigure = { model: string; corrections: number; words: number; per1000: number };

export type LanguageFigure = {
  language: string;
  corrections: number;
  words: number;
  per1000: number;
};

export type CorrectedRecording = {
  ownerName: string;
  recordedLabel: string;
  lengthLabel: string;
  model: string;
  corrections: number;
};

// What Export .zip would hold (C5): the line count, and the panel's one-line summary.
export type CorrectionsExportView = { lines: number; summaryLabel: string };

// GET /api/admin/corrections?days=90 and PUT /api/admin/corrections/settings. 403 admins_only.
export type CorrectionsPageView = {
  enabled: boolean;
  offSinceLabel: string | null;
  joinedCount: number;
  peopleCount: number;
  totals: CorrectionTotals;
  words: CorrectedWord[];
  wordsTotal: number;
  byModel: ModelFigure[];
  byLanguage: LanguageFigure[];
  recordings: CorrectedRecording[];
  // Null only while the server switch is off.
  export: CorrectionsExportView | null;
};

export type SetCorrectionsEnabledRequest = { enabled: boolean };
