import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubFetch } from '../test-support/stubFetch';
import { backupsApi } from './backups';
import type {
  BackupAudioView,
  BackupBusyError,
  BackupCoverageView,
  BackupField,
  BackupFieldError,
  BackupRunState,
  BackupRunView,
  BackupScheduleView,
  BackupSettingsRequest,
  BackupSettingsView,
  BackupStatusKind,
  BackupStatusView,
  BackupTestRequest,
  BackupTestView,
  BackupsView,
} from './backupsTypes';

// Vitest runs from the package folder; the golden files are two folders up.
const folder = join(process.cwd(), '../contracts/backups');
const read = <T>(file: string): T => JSON.parse(readFileSync(join(folder, file), 'utf8')) as T;
const keys = (value: object) => Object.keys(value).sort();

// Compile-time exact: a key added to or dropped from a type fails the build until its list follows.
const pageKeys: Record<keyof BackupsView, true> = {
  status: true,
  coverage: true,
  settings: true,
  audio: true,
  schedule: true,
  history: true,
};
const statusKeys: Record<keyof BackupStatusView, true> = {
  kind: true,
  label: true,
  text: true,
  canRun: true,
  notice: true,
};
const coverageKeys: Record<keyof BackupCoverageView, true> = {
  name: true,
  included: true,
  text: true,
};
const settingsKeys: Record<keyof BackupSettingsView, true> = {
  enabled: true,
  provider: true,
  bucket: true,
  region: true,
  endpointUrl: true,
  prefix: true,
  forcePathStyle: true,
  accessKeyId: true,
  hasSecretKey: true,
  folderPath: true,
  cron: true,
  keepCount: true,
  includeAudio: true,
  passphraseGeneration: true,
  savedLabel: true,
};
const audioKeys: Record<keyof BackupAudioView, true> = { inFolder: true, note: true };
const scheduleKeys: Record<keyof BackupScheduleView, true> = {
  valid: true,
  error: true,
  description: true,
  nextRuns: true,
};
const runKeys: Record<keyof BackupRunView, true> = {
  id: true,
  startedLabel: true,
  byLabel: true,
  state: true,
  stateLabel: true,
  tookLabel: true,
  databaseLabel: true,
  audioLabel: true,
  passphraseLabel: true,
  note: true,
};
const settingsRequestKeys: Record<keyof BackupSettingsRequest, true> = {
  enabled: true,
  provider: true,
  bucket: true,
  region: true,
  endpointUrl: true,
  prefix: true,
  forcePathStyle: true,
  accessKeyId: true,
  secretKey: true,
  folderPath: true,
  cron: true,
  keepCount: true,
  includeAudio: true,
  passphrase: true,
};
const testRequestKeys: Record<keyof BackupTestRequest, true> = {
  provider: true,
  bucket: true,
  region: true,
  endpointUrl: true,
  prefix: true,
  forcePathStyle: true,
  accessKeyId: true,
  secretKey: true,
  folderPath: true,
};
const testKeys: Record<keyof BackupTestView, true> = { ok: true, message: true };
const fieldErrorKeys: Record<keyof BackupFieldError, true> = { error: true, field: true };
const busyKeys: Record<keyof BackupBusyError, true> = { error: true };
const kinds: Record<BackupStatusKind, true> = {
  notSetUp: true,
  unreadable: true,
  running: true,
  ok: true,
  neverRun: true,
  failing: true,
  overdue: true,
};
const states: Record<BackupRunState, true> = {
  running: true,
  succeeded: true,
  failed: true,
  removed: true,
};
const fields: Record<BackupField, true> = {
  provider: true,
  bucket: true,
  region: true,
  endpointUrl: true,
  prefix: true,
  accessKeyId: true,
  secretKey: true,
  folderPath: true,
  cron: true,
  keepCount: true,
  passphrase: true,
};

const pages = [
  'page.json',
  'page-not-set-up.json',
  'page-running.json',
  'page-s3-audio-failed.json',
  'page-unreadable.json',
];

describe('golden files in src/contracts/backups', () => {
  it('has every golden file this test covers', () => {
    expect(readdirSync(folder).length).toBe(14);
  });

  it.each(pages)('%s is a BackupsView', (file) => {
    const view = read<BackupsView>(file);
    expect(keys(view)).toEqual(keys(pageKeys));
    expect(keys(view.status)).toEqual(keys(statusKeys));
    expect(keys(kinds)).toContain(view.status.kind);
    for (const row of view.coverage) expect(keys(row)).toEqual(keys(coverageKeys));
    expect(keys(view.settings)).toEqual(keys(settingsKeys));
    expect(keys(view.audio)).toEqual(keys(audioKeys));
    expect(keys(view.schedule)).toEqual(keys(scheduleKeys));
    for (const run of view.history) {
      expect(keys(run)).toEqual(keys(runKeys));
      expect(keys(states)).toContain(run.state);
    }
  });

  it.each(['preview.json', 'preview-refused.json'])('%s is a BackupScheduleView', (file) =>
    expect(keys(read<BackupScheduleView>(file))).toEqual(keys(scheduleKeys)),
  );

  it.each(['settings-request.json', 'settings-request-s3.json'])(
    '%s is a BackupSettingsRequest',
    (file) => expect(keys(read<BackupSettingsRequest>(file))).toEqual(keys(settingsRequestKeys)),
  );

  it('test-request.json is a BackupTestRequest', () => {
    expect(keys(read<BackupTestRequest>('test-request.json'))).toEqual(keys(testRequestKeys));
  });

  it.each(['test-ok.json', 'test-failed.json'])('%s is a BackupTestView', (file) =>
    expect(keys(read<BackupTestView>(file))).toEqual(keys(testKeys)),
  );

  it('error-field.json is a BackupFieldError', () => {
    const error = read<BackupFieldError>('error-field.json');
    expect(keys(error)).toEqual(keys(fieldErrorKeys));
    expect(keys(fields)).toContain(error.field);
  });

  it('error-busy.json is a BackupBusyError', () => {
    expect(keys(read<BackupBusyError>('error-busy.json'))).toEqual(keys(busyKeys));
  });
});

describe('backupsApi', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const settings = read<BackupSettingsRequest>('settings-request.json');
  const destination = read<BackupTestRequest>('test-request.json');

  it.each([
    ['get', () => backupsApi.get(), 'GET', '', undefined],
    ['saveSettings', () => backupsApi.saveSettings(settings), 'PUT', '/settings', settings],
    ['test', () => backupsApi.test(destination), 'POST', '/test', destination],
    ['run', () => backupsApi.run(), 'POST', '/run', undefined],
    [
      'schedulePreview',
      () => backupsApi.schedulePreview('0 */6 * * *'),
      'GET',
      '/schedule-preview?cron=0%20*%2F6%20*%20*%20*',
      undefined,
    ],
  ])('%s calls its K7 route', async (_name, call, method, path, body) => {
    const fetchMock = stubFetch(200, {});

    await call();

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`/api/admin/backups${path}`);
    expect(init.method).toBe(method);
    expect(init.body === undefined ? undefined : JSON.parse(init.body)).toEqual(body);
  });
});
