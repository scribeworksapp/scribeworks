// The sample data every picture draws from: one made-up workspace. Imported when a scenario is seeded, never at the top
// level of an area file (the draw spec reads the area files in plain Node, where the app's modules cannot load).
// The cast and recordings are in README.md. No real person, company, recorder brand or phone model appears here.
import type { Services } from '../../src/services/Services';
import { createFakeAuthHeaderSource } from '../../src/auth/fakeAuthHeaderSource';
import { createMemoryRepo } from '../../src/core/recordings/memoryRepo';
import type { NewRecording } from '../../src/core/recordings/RecordingsRepo';
import { createFakeRecordingsApi } from '../../src/core/upload/fakeUpload';
import { createFakeSessionStore } from '../../src/core/session/fakeSessionStore';
import { createFakeSpeakersApi } from '../../src/core/speakers/fakeSpeakersApi';
import type { SpeakerRow, SpeakerSegment } from '../../src/core/speakers/SpeakersApi';
import type { SharedRecordingsPage } from '../../src/core/upload/RecordingsApi';
import type { SummaryCard } from '../../src/core/summary/types';
import type { CleanupView } from '../../src/core/cleanup/types';
import readySummary from '../../../contracts/summaries/summary-card-ready-owners.json';
import neverCleaned from '../../../contracts/cleanup/cleanup-none.json';
import { harness } from '../harnessState';

export const serverUrl = 'https://scribe.example.com';
export const cast = {
  alex: { name: 'Alex Morgan', email: 'alex@example.com' },
  priya: { name: 'Priya Nair' },
  sam: { name: 'Sam Lee' },
  lena: { name: 'Lena Fischer' },
};
export const sourceName = 'Voice recorder';
// The screens that print "now" are given this time, so the lists read the same on every run.
export const now = () => new Date('2026-12-05T10:48:00+07:00');

// The signed-in owner and admin. `admin: false` is the same person without the admin steps and sections.
export function seedSession(admin = true): Partial<Services> {
  const session = createFakeSessionStore({
    serverUrl,
    secret: 'swd_harness',
    deviceId: 'd1',
    me: {
      signedIn: true,
      name: cast.alex.name,
      email: cast.alex.email,
      photoUrl: null,
      state: 'approved',
      isAdmin: admin,
    },
  });
  return { session, authHeaders: createFakeAuthHeaderSource(session) };
}

const recording = (
  title: string,
  sourceKind: NewRecording['sourceKind'],
  source: string,
  recordedAt: string,
  durationMs: number,
  externalId: string,
): NewRecording => ({
  title,
  sourceKind,
  sourceName: source,
  recordedAt,
  durationMs,
  externalId,
  audioUri: null,
  mimeType: 'audio/mp4',
});

// The recordings API fake with nothing shared with Alex: the Recordings list then has no Shared chip, as for a person
// with nothing shared.
const noShared: SharedRecordingsPage = {
  rows: [],
  sources: [],
  total: 0,
  totalDurationMs: 0,
  isEmpty: true,
  owner: 'others',
  counts: { mine: 0, sharedWithMe: 0, all: 0 },
};
function seedApi() {
  const api = createFakeRecordingsApi();
  api.listShared = async () => noShared;
  return api;
}

// The home list: five finished recordings, newest first, the same as the web sample's. "Weekly planning" has a copy on
// the server (server-1).
export async function seedRecordings(): Promise<Partial<Services>> {
  let n = 0;
  const repo = createMemoryRepo({
    now: () => '2026-12-05T10:48:00+07:00',
    newId: () => `rec-${++n}`,
  });
  const rows: [NewRecording, Record<string, unknown>][] = [
    [
      recording(
        'Candidate interview, backend',
        'plaud',
        sourceName,
        '2026-12-04T14:00:00+07:00',
        3520000,
        'e',
      ),
      { words: 8951 },
    ],
    [
      recording(
        'Supplier call, Bangkok',
        'mic',
        'Phone mic',
        '2026-12-04T11:20:00+07:00',
        1122000,
        'g',
      ),
      { words: 2310 },
    ],
    [
      recording('Weekly planning', 'plaud', sourceName, '2026-12-03T10:00:00+07:00', 1915000, 'a'),
      { serverId: 'server-1', words: 4402, language: 'en', audioUploaded: true },
    ],
    [
      recording(
        'Lecture 6: Consensus and Raft',
        'file',
        'Files',
        '2026-12-03T09:00:00+07:00',
        4865000,
        'f',
      ),
      { words: 11872 },
    ],
    [
      recording(
        'Voice note: contractor list',
        'mic',
        'Phone mic',
        '2026-12-01T08:41:00+07:00',
        192000,
        'b',
      ),
      { words: 402 },
    ],
  ];
  for (const [input, extra] of rows) {
    const { recording: added } = await repo.add({
      ...input,
      audioUri: extra.serverId ? 'file:///harness/a.m4a' : null,
    });
    await repo.update(added.id, { stage: 'uploaded', ...extra });
  }
  return { repo, api: seedApi() };
}

const clock = (s: number) => {
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
};
const mmss = (s: number) => clock(s).slice(3);
const m_ss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const ids = {
  alex: '7e21a9c4-0b5d-4f38-9a62-c1d84e5f2a01',
  priya: '7e21a9c4-0b5d-4f38-9a62-c1d84e5f2a02',
  sam: '7e21a9c4-0b5d-4f38-9a62-c1d84e5f2a03',
  lena: '7e21a9c4-0b5d-4f38-9a62-c1d84e5f2a04',
};
type Who = keyof typeof ids;

const people: { key: Who; name: string; initials: string; isYou: boolean }[] = [
  { key: 'alex', name: cast.alex.name, initials: 'AM', isYou: true },
  { key: 'priya', name: cast.priya.name, initials: 'PN', isYou: false },
  { key: 'sam', name: cast.sam.name, initials: 'SL', isYou: false },
  { key: 'lena', name: cast.lena.name, initials: 'LF', isYou: false },
];

// The 14 lines of "Weekly planning", copied from the web sample (src/ScribeWorks.Client/pictures/sample/recordings.ts):
// [start seconds, speaker, raw text, clean text]. The clean text drops fillers and repeats. Each line runs to the next
// one, and the last to the end of the recording.
const durationS = 1915;
const lines: [number, Who, string, string][] = [
  [
    0,
    'alex',
    "Okay, um, let's get started. Thanks for coming.",
    "Okay, let's get started. Thanks for coming.",
  ],
  [
    95,
    'alex',
    'First item is the one point four release. Where are we?',
    'First item is the 1.4 release. Where are we?',
  ],
  [
    190,
    'priya',
    'So, the backend is done. We, we only have the export bug left.',
    'The backend is done. We only have the export bug left.',
  ],
  [
    340,
    'sam',
    "Right, the export bug. It's the timestamps, you know, they drop in the Markdown file.",
    'The export bug is the timestamps. They drop in the Markdown file.',
  ],
  [480, 'alex', 'Can that be fixed by Monday?', 'Can that be fixed by Monday?'],
  [
    560,
    'sam',
    'Yes, I can do it Monday morning, if Priya reviews it the same day.',
    'Yes, I can do it Monday morning, if Priya reviews it the same day.',
  ],
  [
    700,
    'priya',
    "That's fine. I'll block the afternoon.",
    "That's fine. I'll block the afternoon.",
  ],
  [
    790,
    'lena',
    'From the testing side, uh, we need a build by Tuesday noon to cover both phones.',
    'From the testing side, we need a build by Tuesday noon to cover both phones.',
  ],
  [
    1010,
    'alex',
    'Then we cut the release candidate Tuesday at noon. Agreed?',
    'Then we cut the release candidate Tuesday at noon. Agreed?',
  ],
  [
    1130,
    'lena',
    "Agreed. And I'll need the release notes draft by Monday evening.",
    "Agreed. And I'll need the release notes draft by Monday evening.",
  ],
  [
    1290,
    'alex',
    "I'll write those. Next, the storage budget for the new server.",
    "I'll write those. Next, the storage budget for the new server.",
  ],
  [
    1480,
    'priya',
    "We're at two hundred gigabytes used, and, um, growing about ten a month.",
    "We're at 200 gigabytes used, and growing about 10 a month.",
  ],
  [
    1690,
    'sam',
    "So we're fine for the quarter, but we should add the bucket before spring.",
    'So we are fine for the quarter, but we should add the bucket before spring.',
  ],
  [
    1810,
    'alex',
    "Good. Let's put the bucket in the plan for February. Thanks, everyone.",
    "Good. Let's put the bucket in the plan for February. Thanks, everyone.",
  ],
];
const endOf = (i: number) => lines[i + 1]?.[0] ?? durationS;
const talkSeconds = (who: Who) =>
  lines.reduce((sum, l, i) => (l[1] === who ? sum + endOf(i) - l[0] : sum), 0);

// A summary item that points at a line of the transcript.
const item = (at: number, text: string, owner?: Who) => ({
  text,
  owner: owner ? people.find((p) => p.key === owner)!.name : null,
  noOwnerSaid: false,
  atMs: at * 1000,
  atLabel: mmss(at),
  ownerSpeakerId: owner ? ids[owner] : null,
});
const startOf = (i: number) => lines[i][0];

// "Weekly planning" finished, as the web sample has it: four named speakers (the signed-in person is marked You), a ready
// summary and, unless `clean` is false, clean text. With `clean: false` the server answers as for a recording that was
// never cleaned up. The recording page opens on it. The signed-in session comes with it.
export async function seedWeeklyPlanning({ clean = true }: { clean?: boolean } = {}): Promise<
  Partial<Services>
> {
  const home = await seedRecordings();
  const repo = home.repo!;
  const row = (await repo.list()).find((r) => r.title === 'Weekly planning')!;
  await repo.appendSegments(
    row.id,
    lines.map(([start, , text], i) => ({ startMs: start * 1000, endMs: endOf(i) * 1000, text })),
  );
  const segments: SpeakerSegment[] = lines.map(([start, who, text], index) => ({
    index,
    startMs: start * 1000,
    endMs: endOf(index) * 1000,
    timeLabel: clock(start),
    text,
    speakerId: ids[who],
    languageTag: null,
  }));
  const rows: SpeakerRow[] = people.map((p, i) => {
    const mine = lines.filter((l) => l[1] === p.key);
    return {
      id: ids[p.key],
      number: i + 1,
      name: p.name,
      label: p.isYou ? 'You' : p.name,
      initials: p.initials,
      tint: i + 1,
      isYou: p.isYou,
      talkLabel: m_ss(talkSeconds(p.key)),
      sharePct: Math.round((talkSeconds(p.key) / durationS) * 100),
      lines: mine.length,
      isShort: false,
      samples: mine.slice(0, 2).map((l) => ({
        startMs: l[0] * 1000,
        endMs: (l[0] + 8) * 1000,
        text: l[3],
      })),
      match: null,
    };
  });
  const speakers = createFakeSpeakersApi();
  speakers.get = async () => ({
    speakers: {
      state: 'done',
      progressPct: null,
      statusLabel: null,
      errorLabel: null,
      foundLabel: '3 Dec 2026, 10:45 · on server',
      engineLabel: 'pyannote-seg-3.0',
      fixesLabel: null,
      shortLabel: null,
      source: null,
      sourceTag: null,
      footerLabel: null,
      peopleLabel: null,
      peopleCount: null,
      rows,
      timeline: lines.map(([start, who], i) => ({
        speakerId: ids[who],
        startMs: start * 1000,
        endMs: endOf(i) * 1000,
        startLabel: clock(start),
      })),
    },
    segments,
    audioUrl: `${serverUrl}/api/recordings/server-1/audio`,
  });

  const api = seedApi();
  const card = readySummary as unknown as SummaryCard;
  api.summaries.set('server-1', {
    ...card,
    template: { ...card.template!, label: 'Meeting · detected' },
    madeLabel: 'Made 3 Dec 10:46',
    overview:
      'The team will cut the 1.4 release candidate on Tuesday at noon. The export bug is the only blocker, and the storage bucket goes into the February plan.',
    sections: [
      {
        heading: 'Key points',
        items: [
          item(startOf(2), 'The backend for 1.4 is done. Only the export bug is left.'),
          item(startOf(11), 'The server holds about 200 GB and grows about 10 GB a month.'),
        ],
      },
      {
        heading: 'Decisions',
        items: [
          item(startOf(8), 'Cut the release candidate on Tuesday at noon.'),
          item(startOf(13), 'Add the storage bucket to the February plan.'),
        ],
      },
      {
        heading: 'Action items',
        items: [
          item(startOf(5), 'Fix the dropped timestamps in the Markdown export by Monday.', 'sam'),
          item(startOf(6), 'Review the export fix the same day.', 'priya'),
          item(startOf(10), 'Write the release notes draft by Monday evening.', 'alex'),
        ],
      },
    ],
    markdown: null,
    copyText: null,
    details: {
      template: 'Meeting · detected',
      detected: 'Meeting · 94% sure',
      runnerUp: '1:1 · 4%',
      sampleRead: '00:00–03:11 (first 10%)',
      made: '3 Dec 10:46 · after upload',
      model: 'example-model',
      sentTo: 'scribe.example.com · text only',
      parts: '1 (fits in one)',
      versions: '1',
    },
  });
  if (clean) {
    // The ready golden carries only the three mode options and the card labels, which are replaced here.
    const view = neverCleaned as unknown as CleanupView;
    api.cleanups.set('server-1', {
      ...view,
      state: 'ready',
      mode: 'light',
      pillLabel: 'Cleaned · Light',
      banner: null,
      card: {
        modeLabel: 'Light',
        cleanedLabel: '3 Dec 10:47',
        modelLabel: 'example-model',
        changesLabel: '31 words removed · 6 rewrites',
        vocabularyLabel: '2 fixes, 2 words: Priya, Markdown',
        keptRawLabel: 'none',
      },
      segments: lines.map(([start, who, , text], index) => ({
        index,
        startMs: start * 1000,
        timeLabel: mmss(start),
        text,
        paragraphStart: index === 0 || lines[index - 1][1] !== who,
        keptRaw: false,
        fixes: [],
      })),
    });
  } else {
    api.cleanups.set('server-1', neverCleaned as unknown as CleanupView);
  }
  harness.params = { id: row.id };
  harness.player = { playing: false, currentTime: 0 };
  return { ...home, ...seedSession(), speakers, api };
}
