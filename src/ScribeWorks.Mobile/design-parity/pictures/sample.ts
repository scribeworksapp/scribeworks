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
import type { SummaryCard } from '../../src/core/summary/types';
import type { CleanupView } from '../../src/core/cleanup/types';
import readySummary from '../../../contracts/summaries/summary-card-ready-owners.json';
import readyCleanup from '../../../contracts/cleanup/cleanup-ready.json';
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

// The home list: five finished recordings, newest first. "Weekly planning" has a copy on the server (server-1).
export async function seedRecordings(): Promise<Partial<Services>> {
  let n = 0;
  const repo = createMemoryRepo({
    now: () => '2026-12-05T10:48:00+07:00',
    newId: () => `rec-${++n}`,
  });
  const rows: [NewRecording, Record<string, unknown>][] = [
    [
      recording(
        'Voice note: contractor list',
        'mic',
        'Phone mic',
        '2026-12-05T08:41:00+07:00',
        192000,
        'b',
      ),
      {},
    ],
    [
      recording('Weekly planning', 'plaud', sourceName, '2026-12-03T10:00:00+07:00', 1915000, 'a'),
      { serverId: 'server-1', words: 4120, language: 'en', audioUploaded: true },
    ],
    [
      recording(
        'Candidate interview, backend',
        'plaud',
        sourceName,
        '2026-12-03T09:00:00+07:00',
        3520000,
        'e',
      ),
      {},
    ],
    [
      recording(
        'Supplier call, Bangkok',
        'file',
        'Files',
        '2026-12-02T14:20:00+07:00',
        1260000,
        'g',
      ),
      {},
    ],
    [
      recording(
        'Lecture 6: Consensus and Raft',
        'file',
        'Files',
        '2026-12-02T09:00:00+07:00',
        4865000,
        'f',
      ),
      {},
    ],
  ];
  for (const [input, extra] of rows) {
    const { recording: added } = await repo.add({
      ...input,
      audioUri: extra.serverId ? 'file:///harness/a.m4a' : null,
    });
    await repo.update(added.id, { stage: 'uploaded', ...extra });
  }
  return { repo };
}

const ms = (m: number, s: number) => (m * 60 + s) * 1000;
const clock = (t: number) => {
  const s = Math.floor(t / 1000);
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
};

const ids = {
  alex: '11111111-0000-4000-8000-000000000001',
  priya: '11111111-0000-4000-8000-000000000002',
  sam: '11111111-0000-4000-8000-000000000003',
  lena: '11111111-0000-4000-8000-000000000004',
};

// The lines of "Weekly planning" from 13:48: [speaker, start in ms, end in ms, raw text, clean text].
const lines: [keyof typeof ids, number, number, string, string][] = [
  [
    'alex',
    ms(13, 48),
    ms(13, 55),
    'Next one is the onboarding drop-off. Priya, you had numbers?',
    'Next is the onboarding drop-off. Priya, you had numbers?',
  ],
  [
    'priya',
    ms(13, 55),
    ms(14, 3),
    'Yes. Um, about a third never finish the second screen.',
    'Yes. About a third never finish the second screen.',
  ],
  [
    'priya',
    ms(14, 3),
    ms(14, 12),
    "Most of them leave on the microphone prompt, before we've said why we need it.",
    "Most of them leave on the microphone prompt, before we've said why we need it.",
  ],
  [
    'sam',
    ms(14, 12),
    ms(14, 21),
    "I'd move the prompt to the first time they press record.",
    "I'd move the prompt to the first time they press record.",
  ],
  [
    'lena',
    ms(14, 21),
    ms(14, 40),
    "We'd need new copy for the line above the button, though.",
    "We'd need new copy for the line above the button, though.",
  ],
  [
    'sam',
    ms(14, 40),
    ms(14, 52),
    "I can write that. Send me the screen and I'll have two options by Friday.",
    "I can write that. Send me the screen and I'll have two options by Friday.",
  ],
  [
    'alex',
    ms(14, 52),
    ms(15, 6),
    'Good. Sam makes the change, and we test both lines of copy next week.',
    'Good. Sam makes the change, and we test both lines of copy next week.',
  ],
  [
    'priya',
    ms(15, 6),
    ms(15, 14),
    "I'll book five usability sessions for Tuesday.",
    "I'll book five usability sessions for Tuesday.",
  ],
];

const people: { key: keyof typeof ids; name: string; initials: string; isYou: boolean }[] = [
  { key: 'alex', name: cast.alex.name, initials: 'AM', isYou: true },
  { key: 'priya', name: cast.priya.name, initials: 'PN', isYou: false },
  { key: 'sam', name: cast.sam.name, initials: 'SL', isYou: false },
  { key: 'lena', name: cast.lena.name, initials: 'LF', isYou: false },
];

// "Weekly planning" finished: four named speakers (the signed-in person is marked You), a ready summary and clean text.
// The recording page opens on it. The signed-in session comes with it.
export async function seedWeeklyPlanning(): Promise<Partial<Services>> {
  const home = await seedRecordings();
  const repo = home.repo!;
  const row = (await repo.list()).find((r) => r.title === 'Weekly planning')!;
  await repo.appendSegments(
    row.id,
    lines.map(([, start, end, text]) => ({ startMs: start, endMs: end, text })),
  );
  const segments: SpeakerSegment[] = lines.map(([who, start, end, text], index) => ({
    index,
    startMs: start,
    endMs: end,
    timeLabel: clock(start),
    text,
    speakerId: ids[who],
    languageTag: null,
  }));
  const rows: SpeakerRow[] = people.map((p, i) => {
    const mine = lines.filter(([who]) => who === p.key);
    const talk = mine.reduce((sum, [, s, e]) => sum + (e - s), 0);
    return {
      id: ids[p.key],
      number: i + 1,
      name: p.name,
      label: p.name,
      initials: p.initials,
      tint: i + 1,
      isYou: p.isYou,
      talkLabel: `${Math.floor(talk / 60000)}:${String(Math.floor(talk / 1000) % 60).padStart(2, '0')}`,
      sharePct: Math.round((talk / (ms(15, 14) - ms(13, 48))) * 100),
      lines: mine.length,
      isShort: false,
      samples: mine.slice(0, 2).map(([, s, e, text]) => ({ startMs: s, endMs: e, text })),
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
      engineLabel: null,
      fixesLabel: null,
      shortLabel: null,
      source: null,
      sourceTag: null,
      footerLabel: null,
      peopleLabel: null,
      peopleCount: null,
      rows,
      timeline: lines.map(([who, start, end]) => ({
        speakerId: ids[who],
        startMs: start,
        endMs: end,
        startLabel: clock(start),
      })),
    },
    segments,
    audioUrl: `${serverUrl}/api/recordings/server-1/audio`,
  });

  const api = createFakeRecordingsApi();
  const ownerOf = (who: keyof typeof ids) => ({
    owner: people.find((p) => p.key === who)!.name,
    noOwnerSaid: false,
    ownerSpeakerId: ids[who],
  });
  const item = (text: string, atMs: number, owner?: keyof typeof ids) => ({
    text,
    owner: null,
    noOwnerSaid: false,
    atMs,
    atLabel: `${String(Math.floor(atMs / 60000)).padStart(2, '0')}:${String(Math.floor(atMs / 1000) % 60).padStart(2, '0')}`,
    ownerSpeakerId: null,
    ...(owner ? ownerOf(owner) : {}),
  });
  const card = readySummary as unknown as SummaryCard;
  api.summaries.set('server-1', {
    ...card,
    madeLabel: 'Made 3 Dec 10:41',
    overview:
      'The team looked at where people leave onboarding. A third never finish the second screen, mostly at the microphone prompt. They agreed to ask for the microphone when someone first presses record, and to test two lines of copy next week.',
    sections: [
      {
        heading: 'Key points',
        items: [
          item('About a third of people never finish the second screen.', ms(13, 55)),
          item(
            'Most leave on the microphone prompt, before the app says why it needs it.',
            ms(14, 3),
          ),
        ],
      },
      {
        heading: 'Decisions',
        items: [item('Ask for the microphone the first time someone presses record.', ms(14, 12))],
      },
      {
        heading: 'Action items',
        items: [
          item('Write two options for the line above the button, by Friday.', ms(14, 40), 'sam'),
          item('Book five usability sessions for Tuesday.', ms(15, 6), 'priya'),
        ],
      },
    ],
    markdown: null,
    copyText: null,
    details: null,
  });
  const clean = readyCleanup as unknown as CleanupView;
  api.cleanups.set('server-1', {
    ...clean,
    card: {
      ...clean.card!,
      cleanedLabel: '3 Dec 10:50',
      changesLabel: '12 words removed · 2 rewrites',
      vocabularyLabel: 'no fixes',
      keptRawLabel: 'none',
    },
    segments: lines.map(([, start, , , text], index) => ({
      index,
      startMs: start,
      timeLabel: clock(start).slice(3),
      text,
      paragraphStart: index === 0,
      keptRaw: false,
      fixes: [],
    })),
  });
  harness.params = { id: row.id };
  harness.player = { playing: false, currentTime: 0 };
  return { ...home, ...seedSession(), speakers, api };
}
