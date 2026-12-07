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
};
export type UsagePersonRowView = {
  name: string;
  recordings: number;
  tokensLabel: string;
  costLabel: string;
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
