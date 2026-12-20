import { afterEach, describe, expect, it } from 'vitest';
import { expectMatchesGolden } from '../test-support/goldenShape';
import { stubContract } from '../test-support/stubContract';
import type { CleanupView } from './cleanupTypes';
import { recordingApi } from './recording';
import { getRecordings } from './recordings';
import type { RecordingPage, RecordingRow, RecordingsPage } from './recordingsTypes';
import type { SummaryCard } from './summaryTypes';
import type { TagInput, TagRow, TagsPage } from './tagsTypes';

const row: RecordingRow = {
  id: '',
  title: '',
  sourceKind: 'mic',
  sourceLabel: '',
  recordedLabel: '',
  lengthLabel: '',
  words: 0,
  phoneName: null,
  startedFromLockScreen: false,
  hasAudio: false,
  ownerName: '',
  ownerPhotoUrl: null,
  access: 'owner',
  sharingLabel: null,
  sharedLabel: null,
  summary: { kind: 'none', label: '' },
  tags: [],
};
const page: RecordingsPage = {
  rows: [row],
  sources: [{ kind: 'mic', label: '', count: 0 }],
  total: 0,
  totalDurationMs: 0,
  isEmpty: false,
  owner: 'all',
  counts: { mine: 0, sharedWithMe: 0, all: 0 },
};
const detail: RecordingPage = {
  id: '',
  title: '',
  sourceKind: 'mic',
  sourceLabel: '',
  recordedLabel: '',
  uploadedLabel: '',
  copiedLabel: '',
  transcribedLabel: '',
  lengthLabel: '',
  durationMs: 0,
  words: 0,
  phoneName: '',
  startedFromLockScreen: false,
  engine: '',
  language: '',
  languages: null,
  audioUrl: '',
  audioLabel: '',
  segments: [
    { index: 0, startMs: 0, endMs: 0, timeLabel: '', text: '', speakerId: null, languageTag: null },
  ],
  speakers: {
    state: 'none',
    progressPct: null,
    statusLabel: null,
    errorLabel: null,
    foundLabel: null,
    engineLabel: null,
    fixesLabel: null,
    shortLabel: null,
    rows: [],
    timeline: [],
    source: null,
    sourceTag: null,
    footerLabel: null,
    peopleLabel: null,
    peopleCount: null,
    matchNote: null,
  },
  access: 'owner',
  ownerName: '',
  sharingLabel: '',
  sharedLabel: null,
  canDownloadAudio: true,
  webhooks: { sendToWebhooks: true, rows: [] },
  summary: {
    state: 'none',
    stateLabel: '',
    stateDetail: null,
    partsDone: null,
    partsTotal: null,
    pollAfterMs: null,
    template: null,
    notSure: null,
    regenerating: null,
    editedLabel: null,
    madeLabel: null,
    olderTemplateVersion: false,
    error: null,
    canSetUp: false,
    overview: null,
    sections: [],
    markdown: null,
    copyText: null,
    details: null,
    suggestedTitle: null,
    transcriptChanged: false,
    tags: [],
  } satisfies SummaryCard,
  cleanup: {
    state: 'none',
    mode: null,
    defaultMode: 'light',
    openIn: 'clean',
    pillLabel: '',
    progress: null,
    banner: null,
    card: null,
    failedParts: [],
    modes: [{ id: 'light', label: '', description: '', isDefault: true }],
    segments: null,
  } satisfies CleanupView,
  canCorrect: false,
  correctWaitLabel: null,
  transcription: {
    state: 'none',
    progressPct: null,
    queuePosition: null,
    statusLabel: null,
    errorLabel: null,
    modelLabel: null,
    whereLabel: null,
    modelNote: null,
    canRetry: false,
  },
};

describe('recordingsTypes', () => {
  let restore = () => {};
  afterEach(() => restore());

  it('matches golden', async () => {
    expectMatchesGolden('recordings/recordings-page.json', page);
    expectMatchesGolden('recordings/recordings-page-empty.json', {
      ...page,
      rows: [],
      sources: [],
    });
    expectMatchesGolden('recordings/recording-page.json', detail);
    expectMatchesGolden('recordings/recording-page-viewer.json', {
      ...detail,
      access: 'viewer',
      uploadedLabel: null,
      phoneName: null,
      sharingLabel: null,
      sharedLabel: '',
      canDownloadAudio: false,
    } satisfies RecordingPage);

    restore = stubContract({
      'GET /api/recordings?owner=others': 'recordings/recordings-page.json',
      'GET /api/recordings?tag=t1': 'recordings/recordings-page.json',
      'POST /api/recordings/r1/hide': { status: 204 },
    });
    expect((await getRecordings('', '', 'others')).counts.sharedWithMe).toBe(1);
    expect((await getRecordings('', '', undefined, '', 't1')).rows).toHaveLength(3);
    await expect(recordingApi.hide('r1')).resolves.toBeUndefined();
  });

  it('has tag types that match the tags golden files', () => {
    const tagRow: TagRow = { id: '', name: '', description: '', colour: '', recordings: 0 };
    const tagsPage: TagsPage = { rows: [tagRow], countLabel: '', fullLabel: null };
    const tagInput: TagInput = { name: '', description: '', colour: '' };
    expectMatchesGolden('tags/tag-row.json', tagRow);
    expectMatchesGolden('tags/tags-page.json', tagsPage);
    expectMatchesGolden('tags/tag-request.json', tagInput);
  });
});
