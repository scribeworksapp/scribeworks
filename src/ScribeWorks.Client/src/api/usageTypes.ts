// GET /api/settings/usage?month=yyyy-MM. Mirrors UsageView; golden files in src/contracts/ai.
export type UsageMonthView = {
  month: string;
  label: string;
  costLabel: string;
  barPct: number;
  selected: boolean;
};
export type UsageCardView = { title: string; value: string; note: string };
export type UsageTaskRowView = {
  label: string;
  detail: string;
  where: 'local' | 'cloud';
  tokensLabel: string;
  costLabel: string;
  // K8 (W8): calls and audio time of server transcription; null for other tasks.
  callsLabel: string | null;
  audioLabel: string | null;
};
export type UsagePersonRowView = {
  name: string;
  recordings: number;
  tokensLabel: string;
  costLabel: string;
  callsLabel: string | null;
  audioLabel: string | null;
};
export type UsageView = {
  scope: 'server' | 'mine';
  month: string;
  monthLabel: string;
  months: UsageMonthView[];
  cards: UsageCardView[];
  byTask: UsageTaskRowView[];
  byPerson: UsagePersonRowView[];
  footnote: string;
};
