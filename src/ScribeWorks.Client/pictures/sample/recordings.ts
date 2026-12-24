// The recordings page and the recording pages. "Weekly planning" is the main recording: summary ready, speakers named
// (Alex Morgan is You), clean text, two webhooks. "Supplier call, Bangkok" is the Thai and English one.
import type { CleanupView } from '../../src/api/cleanupTypes';
import type {
  RecordingPage,
  RecordingRow,
  RecordingsPage,
  SourceKind,
  Speakers,
} from '../../src/api/recordingsTypes';
import type { RecordingAiView } from '../../src/api/aiTypes';
import type { SummaryCard } from '../../src/api/summaryTypes';

// The API's name for the Bluetooth voice recorder kind. Its label on every screen is "Voice recorder".
const RECORDER: SourceKind = 'plaud';
const RECORDER_LABEL = 'Voice recorder';

export const WEEKLY_PLANNING_ID = '3b8f6c2e-91d4-4e07-a5c3-2f0e7d1a4b01';
export const BANGKOK_ID = '3b8f6c2e-91d4-4e07-a5c3-2f0e7d1a4b02';

const none = { kind: 'none', label: 'None' };

function row(r: Partial<RecordingRow> & Pick<RecordingRow, 'id' | 'title'>): RecordingRow {
  return {
    sourceKind: 'mic',
    sourceLabel: 'Phone mic',
    recordedLabel: '',
    lengthLabel: '',
    words: 0,
    phoneName: 'Pixel 8',
    startedFromLockScreen: false,
    hasAudio: true,
    ownerName: 'Alex Morgan',
    ownerPhotoUrl: null,
    access: 'owner',
    sharingLabel: 'Private',
    sharedLabel: null,
    summary: none,
    tags: [],
    ...r,
  };
}

export const RECORDINGS: RecordingsPage = {
  rows: [
    row({
      id: '3b8f6c2e-91d4-4e07-a5c3-2f0e7d1a4b03',
      title: 'Candidate interview, backend',
      sourceKind: RECORDER,
      sourceLabel: RECORDER_LABEL,
      recordedLabel: 'Fri 4 Dec 14:00',
      lengthLabel: '58:40',
      words: 8951,
      summary: { kind: 'has', label: 'Interview' },
    }),
    row({
      id: BANGKOK_ID,
      title: 'Supplier call, Bangkok',
      recordedLabel: 'Fri 4 Dec 11:20',
      lengthLabel: '18:42',
      words: 2310,
      summary: { kind: 'has', label: 'Meeting' },
    }),
    row({
      id: WEEKLY_PLANNING_ID,
      title: 'Weekly planning',
      sourceKind: RECORDER,
      sourceLabel: RECORDER_LABEL,
      recordedLabel: 'Thu 3 Dec 10:00',
      lengthLabel: '31:55',
      words: 4402,
      sharingLabel: 'Shared · 2',
      summary: { kind: 'has', label: 'Meeting' },
    }),
    row({
      id: '3b8f6c2e-91d4-4e07-a5c3-2f0e7d1a4b04',
      title: 'Lecture 6: Consensus and Raft',
      sourceKind: 'file',
      sourceLabel: 'Files',
      recordedLabel: 'Thu 3 Dec 09:00',
      lengthLabel: '1:21:05',
      words: 11872,
      summary: { kind: 'has', label: 'Lecture' },
    }),
    row({
      id: '3b8f6c2e-91d4-4e07-a5c3-2f0e7d1a4b05',
      title: 'Voice note: contractor list',
      recordedLabel: 'Tue 1 Dec 08:41',
      lengthLabel: '3:12',
      words: 402,
    }),
  ],
  sources: [
    { kind: RECORDER, label: RECORDER_LABEL, count: 2 },
    { kind: 'mic', label: 'Phone mic', count: 2 },
    { kind: 'file', label: 'Files', count: 1 },
  ],
  total: 5,
  totalDurationMs: 11_240_000,
  isEmpty: false,
  owner: 'mine',
  counts: { mine: 5, sharedWithMe: 3, all: 8 },
};

export const RECORDINGS_EMPTY: RecordingsPage = {
  rows: [],
  sources: [],
  total: 0,
  totalDurationMs: 0,
  isEmpty: true,
  owner: 'mine',
  counts: { mine: 0, sharedWithMe: 0, all: 0 },
};

const ALEX = '7e21a9c4-0b5d-4f38-9a62-c1d84e5f2a01';
const PRIYA = '7e21a9c4-0b5d-4f38-9a62-c1d84e5f2a02';
const SAM = '7e21a9c4-0b5d-4f38-9a62-c1d84e5f2a03';
const LENA = '7e21a9c4-0b5d-4f38-9a62-c1d84e5f2a04';

// [start seconds, speaker, raw text, clean text]. The clean text drops fillers and repeats. Each line runs to the next one,
// and the last runs to the end of the recording (DURATION_S), so the speaker totals add up to its length.
const DURATION_S = 1915;
const LINES: [number, string, string, string][] = [
  [
    0,
    ALEX,
    "Okay, um, let's get started. Thanks for coming.",
    "Okay, let's get started. Thanks for coming.",
  ],
  [
    95,
    ALEX,
    'First item is the one point four release. Where are we?',
    'First item is the 1.4 release. Where are we?',
  ],
  [
    190,
    PRIYA,
    'So, the backend is done. We, we only have the export bug left.',
    'The backend is done. We only have the export bug left.',
  ],
  [
    340,
    SAM,
    "Right, the export bug. It's the timestamps, you know, they drop in the Markdown file.",
    'The export bug is the timestamps. They drop in the Markdown file.',
  ],
  [480, ALEX, 'Can that be fixed by Monday?', 'Can that be fixed by Monday?'],
  [
    560,
    SAM,
    'Yes, I can do it Monday morning, if Priya reviews it the same day.',
    'Yes, I can do it Monday morning, if Priya reviews it the same day.',
  ],
  [700, PRIYA, "That's fine. I'll block the afternoon.", "That's fine. I'll block the afternoon."],
  [
    790,
    LENA,
    'From the testing side, uh, we need a build by Tuesday noon to cover both phones.',
    'From the testing side, we need a build by Tuesday noon to cover both phones.',
  ],
  [
    1010,
    ALEX,
    'Then we cut the release candidate Tuesday at noon. Agreed?',
    'Then we cut the release candidate Tuesday at noon. Agreed?',
  ],
  [
    1130,
    LENA,
    "Agreed. And I'll need the release notes draft by Monday evening.",
    "Agreed. And I'll need the release notes draft by Monday evening.",
  ],
  [
    1290,
    ALEX,
    "I'll write those. Next, the storage budget for the new server.",
    "I'll write those. Next, the storage budget for the new server.",
  ],
  [
    1480,
    PRIYA,
    "We're at two hundred gigabytes used, and, um, growing about ten a month.",
    "We're at 200 gigabytes used, and growing about 10 a month.",
  ],
  [
    1690,
    SAM,
    "So we're fine for the quarter, but we should add the bucket before spring.",
    'So we are fine for the quarter, but we should add the bucket before spring.',
  ],
  [
    1810,
    ALEX,
    "Good. Let's put the bucket in the plan for February. Thanks, everyone.",
    "Good. Let's put the bucket in the plan for February. Thanks, everyone.",
  ],
];
const endOf = (i: number) => LINES[i + 1]?.[0] ?? DURATION_S;

const mmss = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const hms = (s: number) => `00:${mmss(s)}`;
const m_ss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const people = [
  { id: ALEX, name: 'Alex Morgan', initials: 'AM', isYou: true },
  { id: PRIYA, name: 'Priya Nair', initials: 'PN', isYou: false },
  { id: SAM, name: 'Sam Lee', initials: 'SL', isYou: false },
  { id: LENA, name: 'Lena Fischer', initials: 'LF', isYou: false },
];

// Talk time is worked out from the lines, so the minutes and the percentages always agree with the length.
const talkSeconds = (id: string) =>
  LINES.reduce((sum, l, i) => (l[1] === id ? sum + endOf(i) - l[0] : sum), 0);

const SPEAKERS: Speakers = {
  state: 'done',
  progressPct: null,
  statusLabel: null,
  errorLabel: null,
  foundLabel: '3 Dec 2026, 10:45 · on server',
  engineLabel: 'pyannote-seg-3.0',
  fixesLabel: null,
  shortLabel: null,
  source: 'server',
  sourceTag: null,
  footerLabel: null,
  peopleLabel: null,
  peopleCount: null,
  matchNote: null,
  rows: people.map((s, n) => {
    const mine = LINES.filter((l) => l[1] === s.id);
    return {
      id: s.id,
      number: n + 1,
      name: s.name,
      label: s.name,
      initials: s.initials,
      tint: n + 1,
      isYou: s.isYou,
      talkLabel: m_ss(talkSeconds(s.id)),
      sharePct: Math.round((talkSeconds(s.id) / DURATION_S) * 100),
      lines: mine.length,
      isShort: false,
      samples: mine.slice(0, 2).map((l) => ({
        startMs: l[0] * 1000,
        endMs: (l[0] + 8) * 1000,
        text: l[3],
      })),
      match: null,
      matchTip: null,
      unmatch: null,
      unmatchLabel: null,
    };
  }),
  timeline: LINES.map((l, i) => ({
    speakerId: l[1],
    startMs: l[0] * 1000,
    endMs: endOf(i) * 1000,
    startLabel: hms(l[0]),
  })),
};

const CLEANUP: CleanupView = {
  state: 'ready',
  mode: 'light',
  defaultMode: 'light',
  openIn: 'clean',
  pillLabel: 'Cleaned · Light',
  progress: null,
  banner: null,
  card: {
    modeLabel: 'Light',
    cleanedLabel: '3 Dec 10:47',
    modelLabel: 'example-model',
    changesLabel: '16 words removed · 6 rewrites',
    vocabularyLabel: '1 fix, 1 word: Markdown',
    keptRawLabel: 'none',
  },
  failedParts: [],
  modes: [
    {
      id: 'verbatim',
      label: 'Verbatim',
      description: 'Every word kept. Fixes punctuation, casing and vocabulary words.',
      isDefault: false,
    },
    {
      id: 'light',
      label: 'Light',
      description:
        'Also removes fillers (um, uh, you know), repeats and false starts. Adds paragraphs.',
      isDefault: true,
    },
    {
      id: 'polished',
      label: 'Polished',
      description:
        'Also smooths broken sentences and grammar. Never adds facts or changes what was said.',
      isDefault: false,
    },
  ],
  segments: LINES.map((l, i) => ({
    index: i,
    startMs: l[0] * 1000,
    timeLabel: mmss(l[0]),
    text: l[3],
    paragraphStart: i === 0 || LINES[i - 1][1] !== l[1],
    keptRaw: false,
    fixes: [],
  })),
};

// A summary item that points at line i of the transcript.
const item = (
  at: [number, string] | number,
  text: string,
  owner: { name: string; id: string } | null = null,
  noOwnerSaid = false,
) => {
  const sec = typeof at === 'number' ? at : at[0];
  return {
    text,
    owner: owner?.name ?? null,
    noOwnerSaid,
    atMs: sec * 1000,
    atLabel: mmss(sec),
    ownerSpeakerId: owner?.id ?? null,
  };
};
const startOf = (i: number) => LINES[i][0];
const who = (i: number) => people.find((p) => p.id === LINES[i][1])!;

const SUMMARY: SummaryCard = {
  state: 'ready',
  stateLabel: 'Ready',
  stateDetail: null,
  partsDone: null,
  partsTotal: null,
  pollAfterMs: null,
  template: {
    id: '1d5e7a90-4c2b-4e83-b6f1-90a3c7d2e001',
    name: 'Meeting',
    label: 'Meeting · detected',
  },
  notSure: null,
  regenerating: null,
  editedLabel: null,
  madeLabel: 'Made 3 Dec 10:46',
  olderTemplateVersion: false,
  error: null,
  canSetUp: false,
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
        item(startOf(5), 'Fix the dropped timestamps in the Markdown export by Monday.', who(5)),
        item(startOf(6), 'Review the export fix the same day.', who(6)),
        item(startOf(10), 'Write the release notes draft by Monday evening.', who(10)),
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
  suggestedTitle: null,
  transcriptChanged: false,
  tags: [],
};

// Every sample recording was transcribed on the phone.
const NO_SERVER_TRANSCRIPTION: RecordingPage['transcription'] = {
  state: 'none',
  progressPct: null,
  queuePosition: null,
  statusLabel: null,
  errorLabel: null,
  modelLabel: null,
  whereLabel: null,
  modelNote: null,
  canRetry: false,
};

export const WEEKLY_PLANNING: RecordingPage = {
  id: WEEKLY_PLANNING_ID,
  title: 'Weekly planning',
  sourceKind: RECORDER,
  sourceLabel: RECORDER_LABEL,
  recordedLabel: 'Thu 3 Dec 2026, 10:00',
  uploadedLabel: '3 Dec 10:44',
  copiedLabel: '3 Dec 10:36 · Pixel 8',
  transcribedLabel: '3 Dec 10:41 · on Pixel 8',
  lengthLabel: '31:55',
  durationMs: DURATION_S * 1000,
  words: 4402,
  phoneName: 'Pixel 8',
  startedFromLockScreen: false,
  engine: 'whisper-small',
  language: 'English (detected)',
  languages: null,
  audioUrl: `/api/recordings/${WEEKLY_PLANNING_ID}/audio`,
  audioLabel: 'opus · 14.6 MB',
  segments: LINES.map((l, i) => ({
    index: i,
    startMs: l[0] * 1000,
    endMs: endOf(i) * 1000,
    timeLabel: hms(l[0]),
    text: l[2],
    speakerId: l[1],
    languageTag: null,
  })),
  speakers: SPEAKERS,
  access: 'owner',
  ownerName: 'Alex Morgan',
  sharingLabel: 'Shared · 2',
  sharedLabel: null,
  canDownloadAudio: true,
  webhooks: {
    sendToWebhooks: true,
    rows: [
      {
        webhookId: 'wh_Ab3dE7',
        name: 'Team archive',
        isServer: true,
        lastLabel: '200 · 3 Dec 2026, 10:48:02 UTC',
        deliveriesUrl: '/settings/webhooks/wh_Ab3dE7/deliveries',
      },
      {
        webhookId: 'wh_7Hc2Lq',
        name: 'Meeting notes',
        isServer: false,
        lastLabel: '200 · 3 Dec 2026, 10:48:03 UTC',
        deliveriesUrl: '/settings/webhooks/wh_7Hc2Lq/deliveries',
      },
    ],
  },
  summary: SUMMARY,
  cleanup: CLEANUP,
  canCorrect: false,
  correctWaitLabel: null,
  transcription: NO_SERVER_TRANSCRIPTION,
};

const NO_SPEAKERS: Speakers = {
  state: 'none',
  progressPct: null,
  statusLabel: null,
  errorLabel: null,
  foundLabel: null,
  engineLabel: null,
  fixesLabel: null,
  shortLabel: null,
  source: null,
  sourceTag: null,
  footerLabel: null,
  peopleLabel: null,
  peopleCount: null,
  matchNote: null,
  rows: [],
  timeline: [],
};

const BANGKOK_S = 1122;
const BANGKOK_LINES: [number, string, string | null][] = [
  [0, 'Thanks for joining. We would like to confirm the delivery dates for the March order.', null],
  [120, 'The first shipment can leave on the tenth, if the deposit arrives this week.', null],
  [300, 'ขอบคุณครับ เรื่องมัดจำผมจะโอนให้วันพรุ่งนี้', 'TH'],
  [480, 'ส่วนใบเสนอราคาฉบับสุดท้าย ผมส่งให้ทางอีเมลแล้วครับ', 'TH'],
  [760, 'Good. We will send the signed order form by Wednesday.', null],
  [940, 'Please also confirm the packaging size for the second shipment.', null],
];

const BANGKOK_SUMMARY: SummaryCard = {
  ...SUMMARY,
  madeLabel: 'Made 4 Dec 11:43',
  overview:
    'The supplier can ship the first part of the March order on the tenth once the deposit arrives. Both sides will exchange the signed order form and the packaging size by Wednesday.',
  sections: [
    {
      heading: 'Key points',
      items: [
        item(
          BANGKOK_LINES[1][0],
          'The first shipment can leave on the tenth if the deposit arrives this week.',
        ),
        item(BANGKOK_LINES[3][0], 'The final quote has been sent by email.'),
      ],
    },
    {
      heading: 'Decisions',
      items: [item(BANGKOK_LINES[2][0], 'The supplier transfers the deposit tomorrow.')],
    },
    {
      heading: 'Action items',
      items: [
        item(BANGKOK_LINES[4][0], 'Send the signed order form by Wednesday.', null, true),
        item(
          BANGKOK_LINES[5][0],
          'Confirm the packaging size for the second shipment.',
          null,
          true,
        ),
      ],
    },
  ],
  details: {
    ...SUMMARY.details!,
    detected: 'Meeting · 88% sure',
    sampleRead: '00:00–01:52 (first 10%)',
    made: '4 Dec 11:43 · after upload',
  },
};

export const BANGKOK: RecordingPage = {
  ...WEEKLY_PLANNING,
  id: BANGKOK_ID,
  title: 'Supplier call, Bangkok',
  sourceKind: 'mic',
  sourceLabel: 'Phone mic',
  recordedLabel: 'Fri 4 Dec 2026, 11:20',
  uploadedLabel: '4 Dec 11:41',
  copiedLabel: null,
  transcribedLabel: '4 Dec 11:40 · on Pixel 8',
  lengthLabel: '18:42',
  durationMs: BANGKOK_S * 1000,
  words: 2310,
  language: 'en',
  languages: {
    label: 'English, Thai',
    mixed: true,
    heardLabel: 'Heard: English 72% · Thai 28% of the words',
    mainLabel: 'English',
    spans: [
      { fromMs: 0, timeLabel: '0:00', label: 'English only', shortLabel: 'EN' },
      { fromMs: 300_000, timeLabel: '5:00', label: 'English and Thai', shortLabel: 'EN + TH' },
      { fromMs: 760_000, timeLabel: '12:40', label: 'English only', shortLabel: 'EN' },
    ],
  },
  audioUrl: `/api/recordings/${BANGKOK_ID}/audio`,
  audioLabel: 'opus · 8.9 MB',
  segments: BANGKOK_LINES.map((l, i) => ({
    index: i,
    startMs: l[0] * 1000,
    endMs: (BANGKOK_LINES[i + 1]?.[0] ?? BANGKOK_S) * 1000,
    timeLabel: hms(l[0]),
    text: l[1],
    speakerId: null,
    languageTag: l[2],
  })),
  speakers: NO_SPEAKERS,
  sharingLabel: 'Private',
  webhooks: { sendToWebhooks: true, rows: [] },
  summary: BANGKOK_SUMMARY,
  cleanup: {
    ...CLEANUP,
    state: 'none',
    mode: null,
    pillLabel: 'Not cleaned up',
    card: null,
    segments: null,
  },
};

// What the page's AI card shows: the models that made the summary and the clean text.
export const RECORDING_AI: RecordingAiView = {
  tasks: [
    {
      task: 'summary',
      label: 'Summary',
      where: 'local',
      modelLabel: 'example-model',
      providerName: 'Office server',
      tokensLabel: '6,210 in · 412 out',
      costLabel: 'free',
      byFallback: false,
      fallbackNote: null,
      splitNote: null,
      waitingFor: null,
    },
    {
      task: 'cleanup',
      label: 'Clean-up',
      where: 'local',
      modelLabel: 'example-model',
      providerName: 'Office server',
      tokensLabel: '6,050 in · 5,880 out',
      costLabel: 'free',
      byFallback: false,
      fallbackNote: null,
      splitNote: null,
      waitingFor: null,
    },
  ],
  totalLabel: null,
  footnote: "Server's models.",
  regenerate: { options: [], canPick: false },
};

// The API calls a recording page makes, for a scene's `api`.
export const recordingApi = (page: RecordingPage) => ({
  [`/api/recordings/${page.id}`]: page,
  [`/api/recordings/${page.id}/ai`]: RECORDING_AI,
});
