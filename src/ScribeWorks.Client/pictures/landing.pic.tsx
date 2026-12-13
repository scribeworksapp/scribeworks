// Pictures for the landing page (scribeworks.app): the web app as it is, one screen per feature.
import type { AgentsView } from '../src/api/agentsTypes';
import type { ChangesToken, ChangesView } from '../src/api/cleanupTypes';
import type { AiSettingsView, DiscoveryView } from '../src/api/aiTypes';
import type { Sharing } from '../src/api/sharingTypes';
import type { DeliveriesPage, WebhookEdit } from '../src/api/webhooksTypes';
import { PEOPLE, recordingApi, WEEKLY_PLANNING, WEEKLY_PLANNING_ID } from './sample';
import { scene } from './scene';

const READY = 'The team will cut the 1.4 release candidate on Tuesday at noon.';
const RECORDING = `/recordings/${WEEKLY_PLANNING_ID}`;

scene({
  name: 'landing-web-recording',
  route: RECORDING,
  api: recordingApi(WEEKLY_PLANNING),
  height: 800,
  ready: READY,
});

// Summary: scrolled so the card sits under the top bar.
scene({
  name: 'landing-summary',
  route: RECORDING,
  api: recordingApi(WEEKLY_PLANNING),
  height: 900,
  ready: READY,
  act: async (page) => {
    await page
      .getByTestId('summary-header')
      .evaluate((h) => window.scrollBy(0, h.getBoundingClientRect().top - 100));
  },
});

// The Changes view, worked out from the sample's own raw and clean text with a word diff (longest common run of words).
// Like the app, it ignores punctuation and casing, so only words that were dropped or reworded are marked.
const plain = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
function wordDiff(raw: string, clean: string): ChangesToken[] {
  const a = raw.split(' ');
  const b = clean.split(' ');
  const same = (x: string, y: string) => plain(x) === plain(y);
  const keep: number[][] = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      keep[i][j] = same(a[i], b[j]) ? keep[i + 1][j + 1] + 1 : Math.max(keep[i + 1][j], keep[i][j + 1]);
  const out: ChangesToken[] = [];
  const add = (text: string, kind: ChangesToken['kind']) => out.push({ text, kind, heardAs: null });
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && same(a[i], b[j])) add(b[j++], 'same'), i++;
    else if (j < b.length && (i === a.length || keep[i][j + 1] >= keep[i + 1][j])) add(b[j++], 'added');
    else add(a[i++], 'removed');
  }
  return out;
}

const CHANGES: ChangesView = {
  segments: WEEKLY_PLANNING.segments.map((seg, i) => ({
    index: i,
    startMs: seg.startMs,
    timeLabel: seg.timeLabel,
    tokens: wordDiff(seg.text, WEEKLY_PLANNING.cleanup.segments![i].text),
  })),
  legend: [
    { kind: 'same', label: 'Unchanged' },
    { kind: 'removed', label: 'Removed' },
    { kind: 'added', label: 'Added or reworded' },
    { kind: 'vocab', label: 'Fixed by your vocabulary' },
  ],
};

// Clean-up: the Changes view of the transcript.
scene({
  name: 'landing-clean-up',
  route: RECORDING,
  api: {
    ...recordingApi(WEEKLY_PLANNING),
    [`/api/recordings/${WEEKLY_PLANNING_ID}/cleanup/changes`]: CHANGES,
  },
  height: 800,
  ready: READY,
  act: async (page) => {
    await page.getByRole('button', { name: 'Changes', exact: true }).click();
    await page
      .getByRole('group', { name: 'Transcript version' })
      .evaluate((g) => window.scrollBy(0, g.getBoundingClientRect().top - 110));
    await page.mouse.move(640, 5);
    await page.waitForTimeout(500);
  },
});

// Speakers: the timeline and the Speakers card, at the top of the page.
scene({
  name: 'landing-speakers',
  route: RECORDING,
  api: recordingApi(WEEKLY_PLANNING),
  height: 1000,
  ready: READY,
  act: async (page) => {
    await page.evaluate(() => window.scrollTo(0, 148));
  },
});

// Share: the dialog an owner opens.
const SHARING: Sharing = {
  linkScope: 'server',
  publicLinksEnabled: false,
  url: `https://scribe.example.com${RECORDING}`,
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

scene({
  name: 'landing-share',
  route: RECORDING,
  api: { ...recordingApi(WEEKLY_PLANNING), [`/api/recordings/${WEEKLY_PLANNING_ID}/sharing`]: SHARING },
  height: 800,
  ready: READY,
  act: async (page) => {
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    await page.getByRole('dialog').getByText('Sam Lee').waitFor();
  },
});

// Models: Settings, AI, with the Add a provider dialog open on a local server.
const GPU = '7c2e3f1b-5d6a-4b8f-8e32-1a4b9d6c8f22';
const OPENROUTER = '6b1d2e0a-4c5f-4a7e-9d21-0f3a8c5b7e11';
const AI: AiSettingsView = {
  isAdmin: true,
  notSetUp: false,
  notSetUpNote: null,
  lockedByEnvironment: false,
  privacyNote:
    "Transcript text for 1 of 3 tasks leaves your network, to OpenRouter and the model's host. OpenRouter is set to use only hosts that don't keep the text. Audio never goes to an LLM.",
  denyDataCollection: true,
  denyDataCollectionNote:
    'Sends provider.data_collection = deny on every OpenRouter call. Some cheap and free models disappear from the picker.',
  providers: [
    {
      id: OPENROUTER,
      name: 'OpenRouter',
      kind: 'openrouter',
      kindLabel: 'OpenRouter',
      where: 'cloud',
      address: 'openrouter.ai',
      modelCount: 2,
      status: 'working',
      statusLabel: 'Working',
      statusSince: 'Since 3 Dec, 09:12',
      creditLabel: '$18.42 left',
      limitLabel: '$25 monthly limit',
      serverLabel: null,
      keyLast4: '3f9a',
      locked: false,
      models: [
        {
          modelId: 'anthropic/claude-haiku-5.5',
          label: 'Claude Haiku 5.5',
          contextTokens: 200000,
          contextLabel: '200k',
          enabled: true,
          splits: false,
        },
        {
          modelId: 'google/gemini-3.1-flash-lite',
          label: 'Gemini 3.1 Flash Lite',
          contextTokens: 1000000,
          contextLabel: '1M',
          enabled: true,
          splits: false,
        },
      ],
    },
  ],
  tasks: [
    {
      task: 'default',
      taskLabel: 'Default',
      usesDefault: false,
      model: { providerId: OPENROUTER, modelId: 'anthropic/claude-haiku-5.5' },
      modelLabel: 'Claude Haiku 5.5',
      providerName: 'OpenRouter',
      where: 'cloud',
      fallback: null,
      fallbackLabel: null,
      fallbackProviderName: null,
      fallbackWhere: null,
      perHourLabel: '$0.016',
      note: null,
      locked: false,
    },
  ],
};
const DISCOVERY: DiscoveryView = {
  serverLabel: 'Ollama 0.9',
  summary: 'Found Ollama 0.9 with 5 models',
  hint: 'Context lengths come from the server. Tick the ones ScribeWorks may use.',
  models: [
    { modelId: 'gemma3:12b', sizeLabel: '8.1 GB', contextTokens: 131072, contextLabel: '131k', canChat: true, splits: false, note: null },
    { modelId: 'qwen3:14b', sizeLabel: '9.3 GB', contextTokens: 40960, contextLabel: '41k', canChat: true, splits: false, note: 'Fits a 2-hour recording in one pass' },
    { modelId: 'llama3.1:8b', sizeLabel: '4.9 GB', contextTokens: 131072, contextLabel: '131k', canChat: true, splits: false, note: null },
    { modelId: 'qwen3:8b', sizeLabel: '5.2 GB', contextTokens: 8192, contextLabel: '8k', canChat: true, splits: true, note: 'Small context: recordings over ~35 min are split into parts' },
    { modelId: 'nomic-embed-text', sizeLabel: '0.3 GB', contextTokens: 8192, contextLabel: '8k', canChat: false, splits: false, note: "Not a chat model, can't be used" },
  ],
};

scene({
  name: 'landing-models',
  route: '/settings/ai',
  api: { '/api/settings/ai': AI, '/api/settings/ai/discover': DISCOVERY, '/api/admin/people': PEOPLE },
  height: 900,
  ready: 'OpenRouter',
  act: async (page) => {
    await page.getByRole('button', { name: 'Add provider' }).click();
    await page.getByTestId('tile-local').click();
    await page.getByLabel('Name').fill('Office GPU');
    await page.getByLabel('Address').fill('http://gpu.example.com:11434');
    await page.getByRole('button', { name: 'Find models' }).click();
    await page.getByText('Found Ollama 0.9 with 5 models').waitFor();
  },
});

// Agents: Settings, Agents.
const AGENTS: AgentsView = {
  mcpUrl: 'https://scribe.example.com/mcp',
  enabled: true,
  canSwitch: true,
  summaryLabel: 'Claude used 3 Dec 11:02',
  agents: [
    { id: 'ag_1', name: 'Claude', site: 'claude.ai', connectedLabel: 'Wed 2 Dec', lastUsedLabel: '3 Dec 11:02', status: 'active', canRename: true },
    { id: 'ag_2', name: 'Cursor', site: 'cursor.com', connectedLabel: 'Tue 1 Dec', lastUsedLabel: 'Not used yet', status: 'active', canRename: true },
  ],
};

scene({
  name: 'landing-agents',
  route: '/settings/agents',
  api: { '/api/agents': AGENTS, '/api/admin/people': PEOPLE },
  height: 900,
  ready: 'Connect an agent',
});

// Webhooks: one webhook's delivery log.
const HOOK = 'wh_7Hc2Lq';
const HEAD = {
  id: HOOK,
  name: 'Meeting notes',
  isServer: false,
  status: { kind: 'retrying', label: 'Retrying' },
  deliveriesCount: 6,
};
const WEBHOOK: WebhookEdit = {
  id: HOOK,
  name: 'Meeting notes',
  url: 'https://hooks.example.com/scribeworks',
  scope: 'user',
  canChooseScope: false,
  events: [
    ['transcript.ready', 'A transcript is ready to read, straight after the recording is uploaded.', true],
    ['cleanup.ready', 'The cleaned-up transcript is ready.', true],
    ['summary.ready', 'A summary was written, or written again.', true],
  ].map(([type, description, selected]) => ({
    type: type as string,
    description: description as string,
    selected: selected as boolean,
    available: true,
    offLabel: null,
    offHint: null,
  })),
  includeText: true,
  active: true,
  status: HEAD.status,
  secretHint: 'whsec_…4d2e',
  oldSecretStopsLabel: null,
  deliveriesCount: 6,
  samples: [],
};
const row = (id: string, time: string, event: string, title: string, http: string, ms: string, tries: string, kind: string, label: string) => ({
  id, timeLabel: time, event, recordingTitle: title, httpLabel: http, durationLabel: ms, triesLabel: tries,
  status: { kind, label }, canRedeliver: true,
});
const DELIVERIES: DeliveriesPage = {
  webhook: HEAD,
  banner: null,
  counts: { all: 6, failed: 1, retrying: 1, skipped: 0 },
  events: ['transcript.ready', 'summary.ready', 'cleanup.ready'],
  retentionLabel: 'Deliveries are kept for 30 days',
  rows: [
    row('d6', '3 Dec 10:48:03', 'summary.ready', 'Weekly planning', '200', '212 ms', '1 try', 'delivered', 'Delivered'),
    row('d5', '3 Dec 10:47:58', 'cleanup.ready', 'Weekly planning', '503', '1.1 s', '2 tries', 'retrying', 'Retrying'),
    row('d4', '3 Dec 10:41:20', 'transcript.ready', 'Weekly planning', '200', '190 ms', '1 try', 'delivered', 'Delivered'),
    row('d3', '2 Dec 16:12:44', 'summary.ready', 'Candidate interview, backend', '404', '95 ms', '5 tries', 'failed', 'Failed'),
    row('d2', '2 Dec 16:05:10', 'transcript.ready', 'Candidate interview, backend', '200', '201 ms', '1 try', 'delivered', 'Delivered'),
    row('d1', '1 Dec 09:30:02', 'transcript.ready', 'Lecture 6: Consensus and Raft', '200', '184 ms', '1 try', 'delivered', 'Delivered'),
  ],
  shownLabel: 'Showing 6 of 6',
  next: null,
};

scene({
  name: 'landing-webhooks',
  route: `/settings/webhooks/${HOOK}/deliveries`,
  api: { [`/api/webhooks/${HOOK}`]: WEBHOOK, [`/api/webhooks/${HOOK}/deliveries`]: DELIVERIES },
  height: 700,
  ready: 'Weekly planning',
});
