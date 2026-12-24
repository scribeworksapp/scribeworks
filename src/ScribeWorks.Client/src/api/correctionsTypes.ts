import type { RecordingPage } from './recordingsTypes';

// C2 of SCR-1425: correcting a line of a transcript. Mirrors src/contracts/corrections/*.json.
export type CorrectionViewName = 'clean' | 'raw';

// POST /api/recordings/{id}/segments/{index}/correction. An empty text removes the line (D25).
export type CorrectLineRequest = {
  view: CorrectionViewName;
  text: string;
  // The line as the person saw it: the server refuses with 409 line_changed when it reads differently now.
  expectedText: string;
};

// Set when the server found a word swap it can offer to write the same way next time.
export type WriteAs = { heardAs: string; writeAs: string };

// The answer to a correction, and to its undo (writeAs null).
export type CorrectionResultView = {
  correctionId: string;
  page: RecordingPage;
  writeAs: WriteAs | null;
};

// The 409 line_changed body: the usual { error } plus the line as it reads now.
export type LineChangedBody = { error: 'line_changed'; currentText: string };
