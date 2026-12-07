// C4: summary settings. Mirrors src/contracts/summary-settings/*.json.
export type SummaryMode = 'detect' | 'fixed';

export type DefaultTemplateOption = {
  id: string;
  name: string;
  kind: string;
  inDetect: boolean;
};

export type YourDefault = {
  mode: SummaryMode;
  templateId: string | null;
  templateName: string | null;
  templates: DefaultTemplateOption[];
};

// The sentence Settings › AI shows about where transcript text goes.
export type SummaryPrivacy = {
  isSetUp: boolean;
  note: string;
  adminName: string | null;
};

export type BackfillStatus = {
  running: boolean;
  withoutSummary: number;
  done: number;
  label: string;
};

export type SummaryAdminDefaults = {
  autoSummarise: boolean;
  newPeopleMode: SummaryMode;
  newPeopleTemplateId: string | null;
  newPeopleTemplateName: string | null;
  backfill: BackfillStatus;
};

// GET /api/settings/summaries (admin: admin is set; member: admin is null)
export type SummarySettings = {
  isAdmin: boolean;
  yourDefault: YourDefault;
  privacy: SummaryPrivacy;
  admin: { defaults: SummaryAdminDefaults } | null;
};

// PUT /api/settings/summaries (admin). The model is set in Settings › AI.
export type SaveSummarySettingsRequest = {
  autoSummarise: boolean;
  newPeopleMode: SummaryMode;
  newPeopleTemplateId: string | null;
};

// PUT /api/settings/summaries/mine
export type SaveMineRequest = { mode: SummaryMode; templateId: string | null };

// POST /api/settings/summaries/backfill
export type BackfillRequest = { action: 'start' | 'stop' };
