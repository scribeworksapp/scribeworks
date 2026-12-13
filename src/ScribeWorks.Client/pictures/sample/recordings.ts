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
    ...r,
  };
}

export const RECORDINGS: RecordingsPage = {
  rows: [
    row({
      id: BANGKOK_ID,
      title: 'Supplier call, Bangkok',
      recordedLabel: 'Fri 5 Dec 11:20',
      lengthLabel: '18:42',
      words: 2310,
      summary: { kind: 'has', label: 'Meeting' },
    }),
    row({
      id: '3b8f6c2e-91d4-4e07-a5c3-2f0e7d1a4b03',
      title: 'Candidate interview, backend',
      sourceKind: RECORDER,
      sourceLabel: RECORDER_LABEL,
      recordedLabel: 'Thu 4 Dec 14:00',
      lengthLabel: '58:40',
      words: 8951,
      summary: { kind: 'has', label: 'Interview' },
    }),
    row({
      id: WEEKLY_PLANNING_ID,
      title: 'Weekly planning',
      sourceKind: RECORDER,
      sourceLabel: RECORDER_LABEL,
      recordedLabel: 'Wed 3 Dec 10:00',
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
      recordedLabel: 'Wed 3 Dec 09:00',
      lengthLabel: '1:21:05',
      words: 11872,
      summary: { kind: 'has', label: 'Lecture' },
    }),
    row({
      id: '3b8f6c2e-91d4-4e07-a5c3-2f0e7d1a4b05',
      title: 'Voice note: contractor list',
      recordedLabel: 'Mon 1 Dec 08:41',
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
  counts: { mine: 5, sharedWithMe: 2, all: 7 },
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

// [start seconds, speaker, raw text, clean text]. The clean text drops fillers and repeats.
const LINES: [number, string, string, string][] = [
  [
    0,
    ALEX,
    "Okay, um, let's get started. Thanks for coming.",
    "Okay, let's get started. Thanks for coming.",
  ],
  [
    9,
    ALEX,
    'First item is the one point four release. Where are we?',
    'First item is the 1.4 release. Where are we?',
  ],
  [
    17,
    PRIYA,
    'So, the backend is done. We, we only have the export bug left.',
    'The backend is done. We only have the export bug left.',
  ],
  [
    31,
    SAM,
    "Right, the export bug. It's the timestamps, you know, they drop in the Markdown file.",
    'The export bug is the timestamps. They drop in the Markdown file.',
  ],
  [46, ALEX, 'Can that be fixed by Thursday?', 'Can that be fixed by Thursday?'],
  [
    52,
    SAM,
    'Yes, I can do it Wednesday, if Priya reviews it the same day.',
    'Yes, I can do it Wednesday, if Priya reviews it the same day.',
  ],
  [64, PRIYA, "That's fine. I'll block the afternoon.", "That's fine. I'll block the afternoon."],
  [
    71,
    LENA,
    'From the testing side, uh, we need a build by Thursday noon to cover both phones.',
    'From the testing side, we need a build by Thursday noon to cover both phones.',
  ],
  [
    86,
    ALEX,
    'Then we cut the release candidate Thursday at noon. Agreed?',
    'Then we cut the release candidate Thursday at noon. Agreed?',
  ],
  [
    95,
    LENA,
    "Agreed. And I'll need the release notes draft by Wednesday evening.",
    "Agreed. And I'll need the release notes draft by Wednesday evening.",
  ],
  [
    108,
    ALEX,
    "I'll write those. Next, the storage budget for the new server.",
    "I'll write those. Next, the storage budget for the new server.",
  ],
  [
    118,
    PRIYA,
    "We're at two hundred gigabytes used, and, um, growing about ten a month.",
    "We're at 200 gigabytes used, and growing about 10 a month.",
  ],
  [
    131,
    SAM,
    "So we're fine for the quarter, but we should add the bucket before spring.",
    'So we are fine for the quarter, but we should add the bucket before spring.',
  ],
  [
    144,
    ALEX,
    "Good. Let's put the bucket in the plan for February. Thanks, everyone.",
    "Good. Let's put the bucket in the plan for February. Thanks, everyone.",
  ],
];

const mmss = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const hms = (s: number) => `00:${mmss(s)}`;

const speakerRows = [
  { id: ALEX, number: 1, name: 'Alex Morgan', initials: 'AM', isYou: true, talk: '9:05', pct: 38 },
  { id: PRIYA, number: 2, name: 'Priya Nair', initials: 'PN', isYou: false, talk: '8:10', pct: 26 },
  { id: SAM, number: 3, name: 'Sam Lee', initials: 'SL', isYou: false, talk: '7:30', pct: 22 },
  {
    id: LENA,
    number: 4,
    name: 'Lena Fischer',
    initials: 'LF',
    isYou: false,
    talk: '7:10',
    pct: 14,
  },
];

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
  rows: speakerRows.map((s) => {
    const mine = LINES.filter((l) => l[1] === s.id);
    return {
      id: s.id,
      number: s.number,
      name: s.name,
      label: s.isYou ? 'You' : s.name,
      initials: s.initials,
      tint: s.number,
      isYou: s.isYou,
      talkLabel: s.talk,
      sharePct: s.pct,
      lines: mine.length,
      isShort: false,
      samples: mine.slice(0, 2).map((l) => ({
        startMs: l[0] * 1000,
        endMs: l[0] * 1000 + 6000,
        text: l[3],
      })),
      match: null,
    };
  }),
  timeline: LINES.map((l, i) => ({
    speakerId: l[1],
    startMs: l[0] * 1000,
    endMs: (LINES[i + 1]?.[0] ?? l[0] + 8) * 1000,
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
    changesLabel: '31 words removed · 6 rewrites',
    vocabularyLabel: '2 fixes, 2 words: Priya, Markdown',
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
  madeLabel: 'Made 3 Dec 10:41',
  olderTemplateVersion: false,
  error: null,
  canSetUp: false,
  overview:
    'The team will cut the 1.4 release candidate on Thursday at noon. The export bug is the only blocker, and the storage bucket goes into the February plan.',
  sections: [
    {
      heading: 'Key points',
      items: [
        {
          text: 'The backend for 1.4 is done. Only the export bug is left.',
          owner: null,
          noOwnerSaid: false,
          atMs: 17000,
          atLabel: '00:17',
          ownerSpeakerId: null,
        },
        {
          text: 'The server holds about 200 GB and grows about 10 GB a month.',
          owner: null,
          noOwnerSaid: false,
          atMs: 118000,
          atLabel: '01:58',
          ownerSpeakerId: null,
        },
      ],
    },
    {
      heading: 'Decisions',
      items: [
        {
          text: 'Cut the release candidate on Thursday at noon.',
          owner: null,
          noOwnerSaid: false,
          atMs: 86000,
          atLabel: '01:26',
          ownerSpeakerId: null,
        },
        {
          text: 'Add the storage bucket to the February plan.',
          owner: null,
          noOwnerSaid: false,
          atMs: 144000,
          atLabel: '02:24',
          ownerSpeakerId: null,
        },
      ],
    },
    {
      heading: 'Action items',
      items: [
        {
          text: 'Fix the dropped timestamps in the Markdown export by Wednesday.',
          owner: 'Sam Lee',
          noOwnerSaid: false,
          atMs: 52000,
          atLabel: '00:52',
          ownerSpeakerId: SAM,
        },
        {
          text: 'Review the export fix the same day.',
          owner: 'Priya Nair',
          noOwnerSaid: false,
          atMs: 64000,
          atLabel: '01:04',
          ownerSpeakerId: PRIYA,
        },
        {
          text: 'Write the release notes draft by Wednesday evening.',
          owner: 'Alex Morgan',
          noOwnerSaid: false,
          atMs: 108000,
          atLabel: '01:48',
          ownerSpeakerId: ALEX,
        },
      ],
    },
  ],
  markdown: null,
  copyText: null,
  details: {
    template: 'Meeting · detected',
    detected: 'Meeting · 94% sure',
    runnerUp: '1:1 · 4%',
    sampleRead: '00:00–03:12 (first 10%)',
    made: '3 Dec 10:41 · after upload',
    model: 'example-model',
    sentTo: 'scribe.example.com · text only',
    parts: '1 (fits in one)',
    versions: '1',
  },
  suggestedTitle: null,
};

export const WEEKLY_PLANNING: RecordingPage = {
  id: WEEKLY_PLANNING_ID,
  title: 'Weekly planning',
  sourceKind: RECORDER,
  sourceLabel: RECORDER_LABEL,
  recordedLabel: 'Wed 3 Dec 2026, 10:00',
  uploadedLabel: '3 Dec 10:44',
  copiedLabel: '3 Dec 10:30 · Pixel 8',
  transcribedLabel: '3 Dec 10:41 · on Pixel 8',
  lengthLabel: '31:55',
  durationMs: 1_915_000,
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
    endMs: (LINES[i + 1]?.[0] ?? l[0] + 8) * 1000,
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
  rows: [],
  timeline: [],
};

const BANGKOK_LINES: [number, string, string | null][] = [
  [0, 'Thanks for joining. We would like to confirm the delivery dates for the March order.', null],
  [9, 'The first shipment can leave on the tenth, if the deposit arrives this week.', null],
  [18, 'ขอบคุณครับ เรื่องมัดจำผมจะโอนให้วันพรุ่งนี้', 'TH'],
  [26, 'ส่วนใบเสนอราคาฉบับสุดท้าย ผมส่งให้ทางอีเมลแล้วครับ', 'TH'],
  [35, 'Good. We will send the signed order form by Friday.', null],
  [43, 'Please also confirm the packaging size for the second shipment.', null],
];

export const BANGKOK: RecordingPage = {
  ...WEEKLY_PLANNING,
  id: BANGKOK_ID,
  title: 'Supplier call, Bangkok',
  sourceKind: 'mic',
  sourceLabel: 'Phone mic',
  recordedLabel: 'Fri 5 Dec 2026, 11:20',
  uploadedLabel: '5 Dec 11:41',
  copiedLabel: null,
  transcribedLabel: '5 Dec 11:40 · on Pixel 8',
  lengthLabel: '18:42',
  durationMs: 1_122_000,
  words: 2310,
  language: 'en',
  languages: {
    label: 'English, Thai',
    mixed: true,
    heardLabel: 'Heard: English 72% · Thai 28% of the words',
    mainLabel: 'English',
    spans: [{ fromMs: 0, timeLabel: '0:00', label: 'English and Thai', shortLabel: 'EN + TH' }],
  },
  audioUrl: `/api/recordings/${BANGKOK_ID}/audio`,
  audioLabel: 'opus · 8.9 MB',
  segments: BANGKOK_LINES.map((l, i) => ({
    index: i,
    startMs: l[0] * 1000,
    endMs: (BANGKOK_LINES[i + 1]?.[0] ?? l[0] + 8) * 1000,
    timeLabel: hms(l[0]),
    text: l[1],
    speakerId: null,
    languageTag: l[2],
  })),
  speakers: NO_SPEAKERS,
  sharingLabel: 'Private',
  webhooks: { sendToWebhooks: true, rows: [] },
  summary: {
    ...SUMMARY,
    state: 'none',
    stateLabel: 'No summary yet',
    template: null,
    madeLabel: null,
    overview: null,
    sections: [],
    details: null,
  },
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
