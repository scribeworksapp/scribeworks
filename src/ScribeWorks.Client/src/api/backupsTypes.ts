// Settings › Backups. Mirrors K7; golden files in src/contracts/backups.

export type BackupStatusKind =
  'notSetUp' | 'unreadable' | 'running' | 'ok' | 'neverRun' | 'failing' | 'overdue';
export type BackupStatusView = {
  kind: BackupStatusKind;
  label: string;
  text: string;
  canRun: boolean;
  notice: string | null;
};
export type BackupCoverageView = { name: string; included: boolean; text: string };

export type BackupProvider = 's3' | 'folder';
export type BackupDestination = {
  provider: BackupProvider;
  bucket: string | null;
  region: string | null;
  endpointUrl: string | null;
  prefix: string | null;
  forcePathStyle: boolean;
  accessKeyId: string | null;
  folderPath: string | null;
};
export type BackupSettingsView = BackupDestination & {
  enabled: boolean;
  hasSecretKey: boolean;
  cron: string;
  keepCount: number;
  includeAudio: boolean;
  passphraseGeneration: number;
  savedLabel: string | null;
};
export type BackupAudioView = { inFolder: boolean; note: string | null };

// GET /api/admin/backups/schedule-preview, and the page's schedule.
export type BackupScheduleView = {
  valid: boolean;
  error: string | null;
  description: string | null;
  nextRuns: string[];
};

export type BackupRunState = 'running' | 'succeeded' | 'failed' | 'removed';
export type BackupRunView = {
  id: string;
  startedLabel: string;
  byLabel: string;
  state: BackupRunState;
  stateLabel: string;
  tookLabel: string;
  databaseLabel: string;
  audioLabel: string;
  passphraseLabel: string;
  note: string | null;
};

// GET /api/admin/backups; saving the settings and starting a run answer with this whole view too.
export type BackupsView = {
  status: BackupStatusView;
  coverage: BackupCoverageView[];
  settings: BackupSettingsView;
  audio: BackupAudioView;
  schedule: BackupScheduleView;
  history: BackupRunView[];
};

// PUT /api/admin/backups/settings. A null secretKey or passphrase keeps the saved one.
export type BackupSettingsRequest = BackupDestination & {
  enabled: boolean;
  secretKey: string | null;
  cron: string;
  keepCount: number;
  includeAudio: boolean;
  passphrase: string | null;
};
// POST /api/admin/backups/test. A null secretKey uses the saved one.
export type BackupTestRequest = BackupDestination & { secretKey: string | null };
export type BackupTestView = { ok: boolean; message: string };

// The field a 400 is about, as ApiError.field.
export type BackupField =
  | 'provider'
  | 'bucket'
  | 'region'
  | 'endpointUrl'
  | 'prefix'
  | 'accessKeyId'
  | 'secretKey'
  | 'folderPath'
  | 'cron'
  | 'keepCount'
  | 'passphrase';
export type BackupFieldError = { error: string; field: BackupField };
// 409 from POST /api/admin/backups/run.
export type BackupBusyError = { error: string };
