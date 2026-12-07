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

export type SummaryPrivacy = {
  isSetUp: boolean;
  host: string | null;
  url: string | null;
  model: string | null;
  adminName: string | null;
};

export type EndpointLockedBy = {
  baseUrl: string | null;
  apiKey: string | null;
  model: string | null;
  contextTokens: string | null;
  requestTimeoutSeconds: string | null;
};

export type SummaryEndpoint = {
  baseUrl: string | null;
  model: string | null;
  contextTokens: number | null;
  requestTimeoutSeconds: number | null;
  hasKey: boolean;
  keyHint: string | null;
  lockedBy: EndpointLockedBy;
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
  admin: { endpoint: SummaryEndpoint; defaults: SummaryAdminDefaults } | null;
};

// PUT /api/settings/summaries (admin). apiKey null keeps the saved key; clearApiKey true removes it (left out otherwise).
export type SaveSummarySettingsRequest = {
  baseUrl: string;
  apiKey: string | null;
  model: string;
  contextTokens: number;
  requestTimeoutSeconds: number;
  autoSummarise: boolean;
  newPeopleMode: SummaryMode;
  newPeopleTemplateId: string | null;
  clearApiKey?: boolean;
};

// PUT /api/settings/summaries/mine
export type SaveMineRequest = { mode: SummaryMode; templateId: string | null };

// POST /api/settings/summaries/test
export type TestConnectionRequest = {
  baseUrl: string;
  apiKey: string | null;
  model: string;
  contextTokens: number;
  requestTimeoutSeconds: number;
};

export type TestConnectionResult = {
  ok: boolean;
  message: string;
  detail: string;
  models: string[];
  seconds: number | null;
  partsEstimate: string | null;
};

// POST /api/settings/summaries/backfill
export type BackfillRequest = { action: 'start' | 'stop' };
