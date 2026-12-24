import type { ModelRefView } from './aiTypes';
import type { TagView } from './tagsTypes';
// C1/C2: summary card and actions. Labels are pre-formatted by the server; no Date objects in the SPA.
// Mirrors src/contracts/summaries/*.json.
export type SummaryState =
  | 'none'
  | 'notSetUp'
  | 'tooShort'
  | 'queued'
  | 'detecting'
  | 'summarising'
  | 'combining'
  | 'failed'
  | 'ready';

export type SummaryTemplateRef = { id: string; name: string; label: string };

export type SummaryChoice = { templateId: string; label: string };

export type SummaryNotSure = { message: string; choices: SummaryChoice[] };

export type SummaryItem = {
  text: string;
  owner: string | null;
  noOwnerSaid: boolean;
  atMs: number | null;
  atLabel: string | null;
  // The recording's speaker this item's owner is, when the server matched one.
  ownerSpeakerId: string | null;
};

export type SummarySection = { heading: string; items: SummaryItem[] };

export type SummaryDetails = {
  template: string;
  detected: string | null;
  runnerUp: string | null;
  sampleRead: string | null;
  made: string;
  model: string;
  sentTo: string;
  parts: string;
  versions: string;
};

// GET /api/recordings/{id}/summary, and RecordingPage.summary
export type SummaryCard = {
  state: SummaryState;
  stateLabel: string;
  stateDetail: string | null;
  partsDone: number | null;
  partsTotal: number | null;
  pollAfterMs: number | null;
  template: SummaryTemplateRef | null;
  notSure: SummaryNotSure | null;
  regenerating: string | null;
  editedLabel: string | null;
  madeLabel: string | null;
  olderTemplateVersion: boolean;
  error: string | null;
  canSetUp: boolean;
  overview: string | null;
  sections: SummarySection[];
  markdown: string | null;
  copyText: string | null;
  details: SummaryDetails | null;
  // The model's title for the recording, while the title is untouched and not dismissed.
  suggestedTitle: string | null;
  // A correction was saved after the summary was made (D4).
  transcriptChanged: boolean;
  // The owner's tags on the recording: a list (empty when none), null for anyone else.
  tags: TagView[] | null;
};

// POST /api/recordings/{id}/summary (202 + SummaryCard)
export type SummariseRequest = { templateId?: string | null; model?: ModelRefView };

// PUT /api/recordings/{id}/summary (200 + SummaryCard)
export type EditSummaryRequest = { markdown: string };

export type SummaryVersion = {
  number: number;
  label: string;
  byLabel: string;
  madeLabel: string;
  isCurrent: boolean;
  previewMarkdown: string;
};

// GET /api/recordings/{id}/summary/versions
export type SummaryVersions = { versions: SummaryVersion[] };

export type SummaryDownloadFormat = 'md' | 'txt' | 'both';

export type SummaryRowKind = 'any' | 'has' | 'none' | 'failed';

// RecordingRow.summary (W11 pill)
export type SummaryRowLabel = { kind: string; label: string };
