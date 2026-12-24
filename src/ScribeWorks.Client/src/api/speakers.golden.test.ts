import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubFetch } from '../test-support/stubFetch';
import type { RecordingPage, TranscriptionStatus } from './recordingsTypes';
import {
  identify,
  merge,
  moveSegments,
  names,
  rename,
  splitSegment,
  unmatchSpeaker,
  unmerge,
} from './speakers';

// Vitest runs from the package folder; the golden files are two folders up.
const contracts = join(process.cwd(), '../contracts');
const read = (file: string): unknown => JSON.parse(readFileSync(join(contracts, file), 'utf8'));

function sent(fetchMock: ReturnType<typeof stubFetch>) {
  const [path, init] = fetchMock.mock.calls[0];
  return { path, method: init.method, body: init.body ? JSON.parse(init.body) : undefined };
}

// Every key a RecordingPage has. A new key in the type fails this test until the golden files carry it.
const pageKeys: (keyof RecordingPage)[] = [
  'id',
  'title',
  'sourceKind',
  'sourceLabel',
  'recordedLabel',
  'uploadedLabel',
  'copiedLabel',
  'transcribedLabel',
  'lengthLabel',
  'durationMs',
  'words',
  'phoneName',
  'startedFromLockScreen',
  'engine',
  'language',
  'languages',
  'audioUrl',
  'audioLabel',
  'segments',
  'speakers',
  'access',
  'ownerName',
  'sharingLabel',
  'sharedLabel',
  'canDownloadAudio',
  'webhooks',
  'summary',
  'cleanup',
  'canCorrect',
  'correctWaitLabel',
  'transcription',
];
const segmentKeys = ['index', 'startMs', 'endMs', 'timeLabel', 'text', 'speakerId', 'languageTag'];
const speakersKeys = [
  'state',
  'progressPct',
  'statusLabel',
  'errorLabel',
  'foundLabel',
  'engineLabel',
  'fixesLabel',
  'shortLabel',
  'rows',
  'timeline',
  'source',
  'sourceTag',
  'footerLabel',
  'peopleLabel',
  'peopleCount',
  'matchNote',
];
const rowKeys = [
  'id',
  'number',
  'name',
  'label',
  'initials',
  'tint',
  'isYou',
  'talkLabel',
  'sharePct',
  'lines',
  'isShort',
  'samples',
  'match',
  'matchTip',
  'unmatch',
  'unmatchLabel',
];

const sorted = (o: object) => Object.keys(o).sort();

describe('speakers api against the golden request files', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('rename sends name-request.json', async () => {
    const fetchMock = stubFetch(200, {});
    const request = read('speakers/name-request.json') as { name: string };
    await rename('r', 's', request.name);
    expect(sent(fetchMock)).toMatchObject({ method: 'PATCH', body: request });
  });

  it('merge sends merge-request.json', async () => {
    const fetchMock = stubFetch(200, {});
    const request = read('speakers/merge-request.json') as { intoSpeakerId: string };
    await merge('r', 's', request.intoSpeakerId);
    expect(sent(fetchMock)).toMatchObject({ method: 'POST', body: request });
    expect(sent(fetchMock).path).toBe('/api/recordings/r/speakers/s/merge');
  });

  it('unmerge sends no body', async () => {
    const fetchMock = stubFetch(200, {});
    await unmerge('r', 's');
    expect(sent(fetchMock)).toMatchObject({ method: 'POST', body: undefined });
  });

  it('unmatchSpeaker posts with no body', async () => {
    const fetchMock = stubFetch(200, {});
    await unmatchSpeaker('r', 's');
    expect(sent(fetchMock)).toMatchObject({ method: 'POST', body: undefined });
    expect(sent(fetchMock).path).toBe('/api/recordings/r/speakers/s/unmatch');
  });

  it('moveSegments sends move-request.json', async () => {
    const fetchMock = stubFetch(200, {});
    const request = read('speakers/move-request.json') as {
      indexes: number[];
      toSpeakerId: string | null;
    };
    await moveSegments('r', request.indexes, request.toSpeakerId);
    expect(sent(fetchMock)).toMatchObject({ method: 'POST', body: request });
    expect(sent(fetchMock).path).toBe('/api/recordings/r/segments/move');
  });

  it('splitSegment sends split-request.json', async () => {
    const fetchMock = stubFetch(200, {});
    const request = read('speakers/split-request.json') as {
      atChar: number;
      toSpeakerId: string | null;
    };
    await splitSegment('r', 12, request.atChar, request.toSpeakerId);
    expect(sent(fetchMock)).toMatchObject({ method: 'POST', body: request });
    expect(sent(fetchMock).path).toBe('/api/recordings/r/segments/12/split');
  });

  it('identify sends identify-request.json', async () => {
    const fetchMock = stubFetch(202, {});
    const request = read('speakers/identify-request.json') as {
      keepFixes: boolean;
      expectedSpeakers: number | null;
    };
    await identify('r', request.keepFixes, request.expectedSpeakers);
    expect(sent(fetchMock)).toMatchObject({ method: 'POST', body: request });
    expect(sent(fetchMock).path).toBe('/api/recordings/r/speakers/identify');
  });

  it('names reads speaker-names.json', async () => {
    const reply = read('speakers/speaker-names.json');
    const fetchMock = stubFetch(200, reply);
    expect(await names('Le')).toEqual(reply);
    expect(sent(fetchMock)).toMatchObject({ method: 'GET', path: '/api/speaker-names?q=Le' });
  });
});

const transcriptionKeys: Record<keyof TranscriptionStatus, true> = {
  state: true,
  progressPct: true,
  queuePosition: true,
  statusLabel: true,
  errorLabel: true,
  modelLabel: true,
  whereLabel: true,
  modelNote: true,
  canRetry: true,
};

describe('recording-page golden files against the RecordingPage type', () => {
  const files = [
    'recordings/recording-page.json',
    'recordings/recording-page-viewer.json',
    'recordings/recording-page-languages.json',
    ...['queued', 'running', 'failed', 'done'].map(
      (state) => `recordings/recording-page-server-${state}.json`,
    ),
    ...readdirSync(join(contracts, 'speakers'))
      .filter((f) => f.startsWith('recording-page-'))
      .map((f) => `speakers/${f}`),
  ];

  it('has every golden file this test is meant to cover', () => {
    expect(files.length).toBe(18);
  });

  it('the shared golden files carry the match note and a "Not" action for who may use it', () => {
    const rows = (name: string) =>
      (read(`speakers/recording-page-speakers-shared-${name}.json`) as RecordingPage).speakers;
    expect(rows('owner').rows.map((row) => row.unmatch)).toEqual([null, 'own', null, 'them']);
    expect(rows('named').rows.map((row) => row.unmatch)).toEqual([null, null, null, 'me']);
    expect(rows('viewer').rows.map((row) => row.unmatch)).toEqual([null, null, null, null]);
    for (const name of ['owner', 'named', 'viewer']) expect(rows(name).matchNote).not.toBeNull();
  });

  it.each(files)('%s has exactly the keys of the type', (file) => {
    const page = read(file) as RecordingPage;
    expect(sorted(page)).toEqual([...pageKeys].sort());
    for (const segment of page.segments) expect(sorted(segment)).toEqual([...segmentKeys].sort());
    expect(sorted(page.speakers)).toEqual([...speakersKeys].sort());
    expect(sorted(page.transcription)).toEqual(sorted(transcriptionKeys));
    for (const row of page.speakers.rows) expect(sorted(row)).toEqual([...rowKeys].sort());
    for (const block of page.speakers.timeline)
      expect(sorted(block)).toEqual(['endMs', 'speakerId', 'startLabel', 'startMs']);
  });
});
