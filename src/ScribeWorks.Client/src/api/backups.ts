import type {
  BackupScheduleView,
  BackupSettingsRequest,
  BackupTestRequest,
  BackupTestView,
  BackupsView,
} from './backupsTypes';
import { api } from './client';

const admin = '/api/admin/backups';

// K7.
export const backupsApi = {
  get: () => api.get<BackupsView>(admin),
  // 400 names the field.
  saveSettings: (body: BackupSettingsRequest) => api.put<BackupsView>(`${admin}/settings`, body),
  // 200 for a destination that fails too (ok is false); 400 names the field.
  test: (body: BackupTestRequest) => api.post<BackupTestView>(`${admin}/test`, body),
  // 202 with the page. 409: a backup is already running.
  run: () => api.post<BackupsView>(`${admin}/run`),
  schedulePreview: (cron: string) =>
    api.get<BackupScheduleView>(`${admin}/schedule-preview?cron=${encodeURIComponent(cron)}`),
};
