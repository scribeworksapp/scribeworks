// Types for the AI settings, model picker, recording AI and usage APIs. They mirror the records in
// ScribeWorks.WebApi/Features/Ai/Contracts; the golden files in src/contracts/ai are the shape.
// Every label (money, tokens, dates) comes from the server.

export type AiTask = 'default' | 'summary' | 'cleanup';
export type AiWhere = 'local' | 'cloud';
export type AiProviderKind = 'openrouter' | 'local' | 'custom';
export type AiProviderStatus =
  'working' | 'not_in_use' | 'unreachable' | 'key_refused' | 'no_credit';

export type ModelRefView = { providerId: string; modelId: string };

// GET /api/settings/ai
export type ProviderModelView = {
  modelId: string;
  label: string;
  contextTokens: number | null;
  contextLabel: string;
  enabled: boolean;
  splits: boolean;
};

export type ProviderView = {
  id: string;
  name: string;
  kind: AiProviderKind;
  kindLabel: string;
  where: AiWhere;
  address: string | null;
  modelCount: number;
  status: AiProviderStatus;
  statusLabel: string;
  statusSince: string | null;
  creditLabel: string;
  limitLabel: string | null;
  serverLabel: string | null;
  keyLast4: string | null;
  locked: boolean;
  // K8: "2 speech models", "1 speech model", "None"; null until the server fills it.
  speechLabel: string | null;
  models: ProviderModelView[];
};

export type TaskModelView = {
  task: AiTask;
  taskLabel: string;
  usesDefault: boolean;
  model: ModelRefView | null;
  modelLabel: string | null;
  providerName: string | null;
  where: AiWhere | null;
  fallback: ModelRefView | null;
  fallbackLabel: string | null;
  fallbackProviderName: string | null;
  fallbackWhere: AiWhere | null;
  perHourLabel: string;
  note: string | null;
  locked: boolean;
};

export type AiSettingsView = {
  isAdmin: boolean;
  notSetUp: boolean;
  notSetUpNote: string | null;
  lockedByEnvironment: boolean;
  privacyNote: string;
  denyDataCollection: boolean;
  denyDataCollectionNote: string;
  providers: ProviderView[];
  tasks: TaskModelView[];
};

export type ProviderModelInput = {
  modelId: string;
  contextTokens: number | null;
  priceInPerMillion: number | null;
  priceOutPerMillion: number | null;
};

// POST /api/settings/ai/providers (200 + ProviderView)
export type AddProviderRequest = {
  kind: AiProviderKind;
  name: string;
  baseUrl: string;
  apiKey: string | null;
  where: AiWhere;
  models: ProviderModelInput[];
};

// PUT /api/settings/ai/providers/{id} (200 + ProviderView)
export type UpdateProviderRequest = {
  name: string;
  baseUrl: string;
  apiKey: string | null;
  where: AiWhere;
  models: ProviderModelInput[];
};

// POST /api/settings/ai/discover
export type DiscoverRequest = { kind: AiProviderKind; baseUrl: string };
export type DiscoveredModelView = {
  modelId: string;
  sizeLabel: string;
  contextTokens: number;
  contextLabel: string;
  canChat: boolean;
  splits: boolean;
  note: string | null;
};
export type DiscoveryView = {
  serverLabel: string;
  summary: string;
  hint: string;
  models: DiscoveredModelView[];
};

// POST /api/settings/ai/openrouter/check
export type KeyCheckRequest = { apiKey: string | null; providerId: string | null };
export type KeyCheckView = {
  works: boolean;
  message: string;
  creditLabel: string;
  limitLabel: string | null;
};

// PUT /api/settings/ai/tasks/{task} (200 + AiSettingsView)
export type TaskModelRequest = { model: ModelRefView | null; fallback: ModelRefView | null };
// PUT /api/settings/ai/privacy (200 + AiSettingsView)
export type PrivacyRequest = { denyDataCollection: boolean };

// GET /api/settings/ai/alerts
export type AiAlertCode = 'provider_unreachable' | 'key_refused' | 'no_credit' | 'model_gone';
export type AiAlertView = {
  code: AiAlertCode;
  providerId: string | null;
  title: string;
  detail: string;
  actionLabel: string | null;
  since: string;
};

// GET /api/settings/ai/models
export type PickerQuery = {
  task?: AiTask;
  q?: string;
  where?: AiWhere;
  minContext?: number;
  provider?: string;
  sort?: string;
};
export type PickerRowView = {
  ref: ModelRefView;
  name: string;
  slug: string;
  provider: string;
  where: AiWhere;
  contextLabel: string;
  splits: boolean;
  inLabel: string;
  outLabel: string;
  perHourLabel: string;
};
export type PickerGroupView = { title: string; rows: PickerRowView[] };
export type PickerView = {
  title: string;
  currentLabel: string;
  counts: { all: number; local: number; cloud: number };
  groups: PickerGroupView[];
  showingLabel: string;
  hiddenCount: number;
  hiddenReason: string | null;
};

// GET /api/settings/ai/samples
export type SampleRecordingView = { id: string; label: string };

// POST /api/settings/ai/models/test
export type ModelTestRequest = { model: ModelRefView; task: AiTask; recordingId: string };
export type ModelTestView = {
  answeredLabel: string;
  usageLabel: string;
  sections: { heading: string; text: string }[];
  note: string;
};

// GET /api/recordings/{id}/ai
export type RecordingAiTaskView = {
  task: string;
  label: string;
  where: AiWhere;
  modelLabel: string;
  providerName: string;
  tokensLabel: string;
  costLabel: string;
  byFallback: boolean;
  fallbackNote: string | null;
  splitNote: string | null;
  waitingFor: string | null;
};
export type RegenerateOptionView = {
  model: ModelRefView;
  label: string;
  subLabel: string;
  costLabel: string;
  where: AiWhere;
};
export type RecordingAiView = {
  tasks: RecordingAiTaskView[];
  totalLabel: string | null;
  footnote: string;
  regenerate: { options: RegenerateOptionView[]; canPick: boolean };
};
