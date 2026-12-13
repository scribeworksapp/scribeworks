// Sample data for the sharing pictures: the owner's Share dialog and what the people it is shared with see.
import type { Sharing } from '../../src/api/sharingTypes';
import type { RecordingPage, RecordingsPage, RecordingRow } from '../../src/api/recordingsTypes';
import { RECORDINGS, WEEKLY_PLANNING } from './recordings';

export const WEEKLY_SHARING: Sharing = {
  linkScope: 'server',
  publicLinksEnabled: false,
  url: 'https://scribe.example.com/recordings/3b8f6c2e-91d4-4e07-a5c3-2f0e7d1a4b01',
  people: [
    {
      userId: '7e21a9c4-0b5d-4f38-9a62-c1d84e5f2a02',
      name: 'Priya Nair',
      email: 'priya@example.com',
      photoUrl: null,
      level: 'view',
      addedLabel: 'added 3 Dec',
      openedLabel: 'opened it 3 Dec',
    },
    {
      userId: '7e21a9c4-0b5d-4f38-9a62-c1d84e5f2a03',
      name: 'Sam Lee',
      email: 'sam@example.com',
      photoUrl: null,
      level: 'view',
      addedLabel: 'added 3 Dec',
      openedLabel: null,
    },
  ],
};

// Weekly planning as Alex sees it when Priya Nair owns it and has shared it.
export const WEEKLY_PLANNING_AS_VIEWER: RecordingPage = {
  ...WEEKLY_PLANNING,
  access: 'viewer',
  ownerName: 'Priya Nair',
  sharingLabel: null,
  sharedLabel: '3 Dec · with you',
  canDownloadAudio: false,
};

const viewerRow = (r: RecordingRow, over: Partial<RecordingRow>): RecordingRow => ({
  ...r,
  access: 'view',
  sharingLabel: null,
  ...over,
});

const [interview, , weekly, lecture] = RECORDINGS.rows;

export const SHARED_WITH_ME: RecordingsPage = {
  ...RECORDINGS,
  rows: [
    viewerRow(weekly, { ownerName: 'Priya Nair', sharedLabel: '3 Dec · with you' }),
    viewerRow(lecture, { ownerName: 'Sam Lee', access: 'link', sharedLabel: 'Link · 2 Dec' }),
    viewerRow(interview, { ownerName: 'Lena Fischer', sharedLabel: '4 Dec · with you' }),
  ],
  sources: RECORDINGS.sources
    .filter((s) => s.kind !== 'mic')
    .map((s) => ({ ...s, count: s.kind === 'file' ? 1 : 2 })),
  total: 3,
  // 31:55, 1:21:05 and 58:40.
  totalDurationMs: 10_300_000,
  owner: 'others',
};
