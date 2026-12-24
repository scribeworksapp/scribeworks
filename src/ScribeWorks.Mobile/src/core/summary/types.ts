// Mirrors C1, the summary card view (src/contracts/summaries/summary-card*.json).
import type { OrUnknown } from '../compat/known';

export const summaryStates = [
  'none',
  'notSetUp',
  'tooShort',
  'queued',
  'waiting',
  'detecting',
  'summarising',
  'combining',
  'failed',
  'ready',
] as const;
// A state this build doesn't know arrives as 'unknown' (see readSummary).
export type SummaryState = OrUnknown<(typeof summaryStates)[number]>;

// A tag as the summary card carries it (src/contracts/tags). The colour is the person's pick; the shades are worked out on the phone.
export interface TagView {
  id: string;
  name: string;
  colour: string;
}

export interface SummaryTemplateRef {
  id: string;
  name: string;
  label: string;
}

export interface SummaryChoice {
  templateId: string;
  label: string;
}

export interface SummaryNotSure {
  message: string;
  choices: SummaryChoice[];
}

export interface SummaryItem {
  text: string;
  owner: string | null;
  noOwnerSaid: boolean;
  atMs: number | null;
  atLabel: string | null;
  ownerSpeakerId?: string | null;
}

export interface SummarySection {
  heading: string;
  items: SummaryItem[];
}

export interface SummaryDetails {
  template: string;
  detected: string | null;
  runnerUp: string | null;
  sampleRead: string | null;
  made: string;
  model: string;
  sentTo: string;
  parts: string;
  versions: string;
}

export interface SummaryCard {
  state: SummaryState;
  stateLabel: string;
  stateDetail: string | null;
  partsDone: number | null;
  partsTotal: number | null;
  // Null when nothing is running: the screen polls only while it is set.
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
  suggestedTitle?: string | null;
  // SCR-1425: a correction was saved on the web after this summary was made. The phone doesn't show it.
  transcriptChanged: boolean;
  // The owner's tags on the recording, read-only here. Null for a shared recording, and when an older server sends none.
  tags?: TagView[] | null;
}
