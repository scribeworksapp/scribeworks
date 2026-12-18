// L8: the server's AI settings and a recording's AI card, as the phone reads them. Labels are pre-formatted by the server.
export interface ModelRefView {
  providerId: string;
  modelId: string;
}

export type AiWhere = 'local' | 'cloud';

export interface AiTaskView {
  task: 'default' | 'summary' | 'cleanup' | 'transcription';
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
  perHourLabel: string | null;
  note: string | null;
  locked: boolean;
}

// What a phone gets from GET /api/settings/ai: always the read-only view, so there are no admin fields to use.
export interface AiSettingsView {
  isAdmin: boolean;
  notSetUp: boolean;
  notSetUpNote: string | null;
  lockedByEnvironment: boolean;
  privacyNote: string;
  denyDataCollection: boolean;
  denyDataCollectionNote: string;
  // Always empty on a phone: providers are an admin's view, which a device session never gets.
  providers: never[];
  tasks: AiTaskView[];
}

export interface RecordingAiTask {
  task: 'summary' | 'cleanup';
  label: string;
  where: AiWhere;
  modelLabel: string;
  providerName: string;
  tokensLabel: string | null;
  costLabel: string | null;
  byFallback: boolean;
  fallbackNote: string | null;
  splitNote: string | null;
  waitingFor: string | null;
}

export interface RegenerateOption {
  model: ModelRefView;
  label: string;
  subLabel: string;
  costLabel: string;
  where: AiWhere;
}

export interface RecordingAiView {
  tasks: RecordingAiTask[];
  totalLabel: string | null;
  footnote: string | null;
  regenerate: { options: RegenerateOption[]; canPick: boolean };
}

// Failures are ApiFailure, except that a recording the person doesn't own, or one the server doesn't have, is null.
export interface AiApi {
  getAiSettings(): Promise<AiSettingsView>;
  getRecordingAi(serverId: string): Promise<RecordingAiView | null>;
}
