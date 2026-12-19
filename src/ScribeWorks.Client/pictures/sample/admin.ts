// Sample data for the admin pictures: the people list, sign-in, AI providers, usage, webhooks and storage.
import type { AiSettingsView } from '../../src/api/aiTypes';
import type { UsageView } from '../../src/api/usageTypes';
import type { DeliveriesPage, WebhookEdit } from '../../src/api/webhooksTypes';
import type { Storage } from '../../src/api/recordingsTypes';
import type { ActivityPage, AgentsView } from '../../src/api/agentsTypes';
import type { ConsentView } from '../../src/api/consentTypes';
import type { People } from '../../src/api/peopleTypes';
import type { SignInCheck, SignInSettings } from '../../src/api/signInSettingsTypes';
import { PEOPLE } from './people';

// The people page with one open invite, so the Invited filter and the row show.
export const ADMIN_PEOPLE: People = {
  ...PEOPLE,
  counts: { ...PEOPLE.counts, invited: 1 },
  invites: [
    {
      id: '4d2c8e10-6a37-4b59-9c01-aa7e3f5d1001',
      email: 'noor@example.com',
      role: 'member',
      expiresLabel: '10 Dec',
    },
  ],
};

// Settings › Sign-in behind a company proxy in token mode.

export const SIGN_IN_SETTINGS: SignInSettings = {
  mode: 'proxy_token',
  modes: [
    { id: 'google', label: 'Google', detail: 'Off. No client id set.', inUse: false },
    {
      id: 'proxy_token',
      label: 'Proxy · token',
      detail: 'A signed token, checked on every request.',
      inUse: true,
    },
    {
      id: 'proxy_header',
      label: 'Proxy · header',
      detail: 'A plain email header from a trusted address.',
      inUse: false,
    },
  ],
  google: null,
  proxy: {
    name: 'Example sign-in',
    rows: [
      {
        label: 'Name shown to people',
        value: 'Example sign-in',
        setting: 'SCRIBEWORKS_AUTH_PROXY_NAME',
      },
      {
        label: 'Token header',
        value: 'X-Forwarded-Access-Token',
        setting: 'SCRIBEWORKS_AUTH_PROXY_TOKEN_HEADER',
      },
      {
        label: 'Issuer',
        value: 'https://login.example.com',
        setting: 'SCRIBEWORKS_AUTH_PROXY_TOKEN_ISSUER',
      },
      {
        label: 'Audience',
        value: 'scribeworks-client-id',
        setting: 'SCRIBEWORKS_AUTH_PROXY_TOKEN_AUDIENCE',
      },
      {
        label: 'Email / name claims',
        value: 'email · name',
        setting: 'SCRIBEWORKS_AUTH_PROXY_EMAIL_CLAIM',
      },
      {
        label: 'Trusted proxies',
        value: '10.0.4.0/24, 127.0.0.1',
        setting: 'SCRIBEWORKS_TRUSTED_PROXIES',
      },
      {
        label: 'Sign-out page',
        value: 'https://login.example.com/logout',
        setting: 'SCRIBEWORKS_AUTH_PROXY_SIGN_OUT_URL',
      },
    ],
    newPeople: 'Approved on first visit',
  },
  firstAdmin: { email: 'alex@example.com', label: 'alex@example.com (done)' },
  passThrough: [
    {
      path: '/api/app/',
      why: "The phone: uploads, reads, live updates and the sign-in code exchange, each with the phone's own key",
    },
    {
      path: '/api/hooks/fetch',
      why: 'Webhook receivers fetch a payload with the token in their delivery',
    },
    { path: '/health', why: 'Health checks' },
    { path: '/mcp', why: 'AI agents, with their own OAuth tokens' },
  ],
};

export const SIGN_IN_CHECK_PASSING: SignInCheck = {
  cameFrom: '10.0.4.12 · a trusted proxy',
  cameFromTrusted: true,
  checks: [
    {
      name: 'header',
      label: 'Token header',
      outcome: 'passed',
      detail: 'X-Forwarded-Access-Token · 1,214 bytes',
    },
    { name: 'signature', label: 'Signature', outcome: 'passed', detail: 'Valid · key 7f3a…' },
    {
      name: 'issuer_audience',
      label: 'Issuer and audience',
      outcome: 'passed',
      detail: 'Both match',
    },
    { name: 'expiry', label: 'Expiry', outcome: 'passed', detail: 'In 54 min' },
    { name: 'email', label: 'Email', outcome: 'passed', detail: 'alex@example.com' },
    { name: 'name', label: 'Name', outcome: 'passed', detail: '"Alex Morgan"' },
  ],
  problem: null,
  signedInBy: 'Your proxy sign-in',
};

export const SIGN_IN_CHECK_FAILING: SignInCheck = {
  cameFrom: '10.0.4.12 · a trusted proxy',
  cameFromTrusted: true,
  checks: [
    {
      name: 'header',
      label: 'Token header',
      outcome: 'passed',
      detail: 'X-Forwarded-Access-Token · 1,214 bytes',
    },
    { name: 'signature', label: 'Signature', outcome: 'passed', detail: 'Valid · key 7f3a…' },
    {
      name: 'issuer_audience',
      label: 'Issuer and audience',
      outcome: 'passed',
      detail: 'Both match',
    },
    { name: 'expiry', label: 'Expiry', outcome: 'failed', detail: 'Token expired 3 min ago' },
    { name: 'email', label: 'Email', outcome: 'not_checked', detail: 'Not checked' },
    { name: 'name', label: 'Name', outcome: 'not_checked', detail: 'Not checked' },
  ],
  problem: {
    title: 'Token expired 3 min ago',
    advice:
      'Sign in through the proxy again. If it keeps happening, check the clocks on the proxy and on this server.',
  },
  signedInBy: 'Your existing session (cookie), so this page still loads',
};

// Settings › AI: OpenRouter for summaries, a GPU box on the office network for clean-up. Key endings are the last four characters only.
const OPENROUTER = '6b1d2e0a-4c5f-4a7e-9d21-0f3a8c5b7e11';
const OFFICE_GPU = '7c2e3f1b-5d6a-4b8f-8e32-1a4b9d6c8f22';
const model = (providerId: string, modelId: string) => ({ providerId, modelId });

export const AI_SETTINGS: AiSettingsView = {
  isAdmin: true,
  notSetUp: false,
  notSetUpNote: null,
  lockedByEnvironment: false,
  privacyNote:
    "Transcript text for 2 of 3 tasks leaves your network, to OpenRouter and the model's host. OpenRouter is set to use only hosts that don't keep the text. Audio never goes to an LLM.",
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
      modelCount: 318,
      status: 'working',
      statusLabel: 'Working',
      statusSince: 'Since 3 Dec, 09:12',
      creditLabel: '$18.42 left',
      limitLabel: '$25 monthly limit',
      serverLabel: null,
      keyLast4: '3f9a',
      locked: false,
      speechLabel: null,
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
    {
      id: OFFICE_GPU,
      name: 'Office GPU',
      kind: 'local',
      kindLabel: 'Local server · Ollama',
      where: 'local',
      address: 'http://ollama.example.internal:11434',
      modelCount: 2,
      status: 'working',
      statusLabel: 'Working',
      statusSince: 'Since 3 Dec, 09:12',
      creditLabel: 'Free',
      limitLabel: null,
      serverLabel: 'Ollama 0.9',
      keyLast4: null,
      locked: false,
      speechLabel: null,
      models: [
        {
          modelId: 'qwen3:14b',
          label: 'qwen3:14b',
          contextTokens: 40960,
          contextLabel: '41k',
          enabled: true,
          splits: false,
        },
        {
          modelId: 'gemma3:12b',
          label: 'gemma3:12b',
          contextTokens: 131072,
          contextLabel: '131k',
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
      model: model(OPENROUTER, 'anthropic/claude-haiku-5.5'),
      modelLabel: 'Claude Haiku 5.5',
      providerName: 'OpenRouter',
      where: 'cloud',
      fallback: model(OPENROUTER, 'google/gemini-3.1-flash-lite'),
      fallbackLabel: 'Gemini 3.1 Flash Lite',
      fallbackProviderName: 'OpenRouter',
      fallbackWhere: 'cloud',
      perHourLabel: '$0.016',
      note: null,
      locked: false,
    },
    {
      task: 'summary',
      taskLabel: 'Summary',
      usesDefault: true,
      model: model(OPENROUTER, 'anthropic/claude-haiku-5.5'),
      modelLabel: 'Claude Haiku 5.5',
      providerName: 'OpenRouter',
      where: 'cloud',
      fallback: model(OPENROUTER, 'google/gemini-3.1-flash-lite'),
      fallbackLabel: 'Gemini 3.1 Flash Lite',
      fallbackProviderName: 'OpenRouter',
      fallbackWhere: 'cloud',
      perHourLabel: '$0.016',
      note: 'Uses the default.',
      locked: false,
    },
    {
      task: 'cleanup',
      taskLabel: 'Clean-up',
      usesDefault: false,
      model: model(OFFICE_GPU, 'qwen3:14b'),
      modelLabel: 'qwen3:14b',
      providerName: 'Office GPU',
      where: 'local',
      fallback: model(OFFICE_GPU, 'gemma3:12b'),
      fallbackLabel: 'gemma3:12b',
      fallbackProviderName: 'Office GPU',
      fallbackWhere: 'local',
      perHourLabel: 'free',
      note: null,
      locked: false,
    },
  ],
};

// Settings › Usage as an admin sees it: the whole server, December 2026 so far (3 December).
export const USAGE: UsageView = {
  scope: 'server',
  month: '2026-12',
  monthLabel: 'Dec 2026',
  months: [
    { month: '2026-10', label: 'Oct', costLabel: '$2.10', barPct: 55, selected: false },
    { month: '2026-11', label: 'Nov', costLabel: '$3.84', barPct: 100, selected: false },
    { month: '2026-12', label: 'Dec 2026', costLabel: '$1.10', barPct: 29, selected: true },
  ],
  cards: [
    {
      title: "Cost on the server's keys",
      value: '$1.10',
      note: '1 to 3 Dec · OpenRouter reported',
    },
    { title: 'Tokens', value: '1.48M', note: 'in and out, all providers' },
    { title: 'Ran locally', value: '57%', note: 'of tokens · free' },
    { title: 'Recordings processed', value: '41', note: '1 used a fallback' },
  ],
  byTask: [
    {
      label: 'Summary',
      detail: 'Haiku 5.5',
      where: 'cloud',
      tokensLabel: '420k',
      costLabel: '$0.98',
      callsLabel: null,
      audioLabel: null,
    },
    {
      label: 'Clean-up',
      detail: 'qwen3:14b',
      where: 'local',
      tokensLabel: '1.05M',
      costLabel: 'free',
      callsLabel: null,
      audioLabel: null,
    },
    {
      label: 'Tests and regenerates',
      detail: 'Any model',
      where: 'cloud',
      tokensLabel: '12,000',
      costLabel: '$0.12',
      callsLabel: null,
      audioLabel: null,
    },
  ],
  byPerson: [
    {
      name: 'Alex Morgan',
      recordings: 18,
      tokensLabel: '640k',
      costLabel: '$0.52',
      callsLabel: null,
      audioLabel: null,
    },
    {
      name: 'Priya Nair',
      recordings: 14,
      tokensLabel: '510k',
      costLabel: '$0.38',
      callsLabel: null,
      audioLabel: null,
    },
    {
      name: 'Sam Lee',
      recordings: 9,
      tokensLabel: '330k',
      costLabel: '$0.20',
      callsLabel: null,
      audioLabel: null,
    },
  ],
  footnote:
    'Cost is what each provider reported per call. Local models report tokens only. Custom endpoints show cost only if you entered prices.',
};

// Settings › Webhooks › Add webhook, filled in: a personal webhook for the Meeting notes receiver.
const EVENTS: [string, string][] = [
  [
    'recording.uploaded',
    'A recording reached the server. Its audio follows if the phone uploads it.',
  ],
  [
    'transcript.ready',
    'A transcript is ready to read, straight after the recording is uploaded, or when the server has transcribed it.',
  ],
  ['cleanup.ready', 'The cleaned-up transcript is ready.'],
  ['summary.ready', 'A summary was written, or written again.'],
  ['speakers.named', 'Someone named or renamed a speaker.'],
  ['recording.deleted', 'A recording was deleted. Sent with IDs only, never content.'],
];

const sampleBody = (type: string) =>
  JSON.stringify(
    {
      type,
      id: 'evt_01JEXK4T9W8K3N2QF',
      occurred_at: '2026-12-03T10:41:05Z',
      webhook: { id: 'wh_7Hc2Lq', scope: 'user' },
      recording: {
        id: '3b8f6c2e-91d4-4e07-a5c3-2f0e7d1a4b01',
        title: 'Weekly planning',
        recorded_at: '2026-12-03T10:00:00Z',
        duration_s: 1915,
        source: 'Voice recorder',
        owner: { id: '7e21a9c4-0b5d-4f38-9a62-c1d84e5f2a01', name: 'Alex Morgan' },
        url: 'https://scribe.example.com/recordings/3b8f6c2e-91d4-4e07-a5c3-2f0e7d1a4b01',
      },
    },
    null,
    2,
  );

export const WEBHOOK_NEW: WebhookEdit = {
  id: null,
  name: '',
  url: '',
  scope: 'user',
  canChooseScope: false,
  events: EVENTS.map(([type, description]) => ({
    type,
    description,
    selected: false,
    available: true,
    offLabel: null,
    offHint: null,
  })),
  includeText: false,
  active: true,
  status: null,
  secretHint: null,
  oldSecretStopsLabel: null,
  deliveriesCount: 0,
  samples: EVENTS.map(([type]) => ({
    type,
    withLinks: sampleBody(type),
    withText: sampleBody(type),
  })),
};

export const WEBHOOK_EDIT: WebhookEdit = {
  ...WEBHOOK_NEW,
  id: 'wh_7Hc2Lq',
  name: 'Meeting notes',
  url: 'https://hooks.example.com/scribeworks',
  events: WEBHOOK_NEW.events.map((e) => ({
    ...e,
    selected: e.type === 'transcript.ready' || e.type === 'summary.ready',
  })),
  status: { kind: 'failing', label: 'Failing' },
  secretHint: 'whsec_…9d2e',
  deliveriesCount: 6,
};

// The delivery log of the Meeting notes webhook, which has started to fail.
export const WEBHOOK_ID = 'wh_7Hc2Lq';

export const DELIVERIES: DeliveriesPage = {
  webhook: {
    id: WEBHOOK_ID,
    name: 'Meeting notes',
    isServer: false,
    status: { kind: 'failing', label: 'Failing' },
    deliveriesCount: 6,
  },
  banner: {
    title: 'The last 3 tries got 502 Bad Gateway',
    text: 'ScribeWorks retries after 1 minute, 1 hour and 6 hours. If 10 deliveries in a row fail, it turns this webhook off and tells you.',
    canRetryNow: true,
    canTurnOn: false,
  },
  counts: { all: 6, failed: 1, retrying: 1, skipped: 1 },
  events: ['recording.uploaded', 'transcript.ready', 'summary.ready', 'webhook.test'],
  retentionLabel: 'Deliveries are kept for 30 days',
  rows: [
    {
      id: 'msg_5Fk8Rt2Yw9Lq3Xz1',
      timeLabel: '3 Dec 2026, 10:46:12 UTC',
      event: 'summary.ready',
      recordingTitle: 'Weekly planning',
      httpLabel: '502',
      durationLabel: '0.4 s',
      triesLabel: '2 of 4',
      status: { kind: 'retrying', label: 'Retrying at 11:47 UTC' },
      canRedeliver: true,
    },
    {
      id: 'msg_1Ye5Hc8Tb3Gq7Ux0',
      timeLabel: '3 Dec 2026, 10:41:05 UTC',
      event: 'transcript.ready',
      recordingTitle: 'Weekly planning',
      httpLabel: '200',
      durationLabel: '284 ms',
      triesLabel: '1',
      status: { kind: 'delivered', label: 'Delivered' },
      canRedeliver: true,
    },
    {
      id: 'msg_9Hn4Bc6Td1Ve7Ky3',
      timeLabel: '3 Dec 2026, 10:36:50 UTC',
      event: 'recording.uploaded',
      recordingTitle: 'Weekly planning',
      httpLabel: '200',
      durationLabel: '312 ms',
      triesLabel: '1',
      status: { kind: 'delivered', label: 'Delivered' },
      canRedeliver: true,
    },
    {
      id: 'msg_3Zq7Lm0Wp5Rs8Xa2',
      timeLabel: '3 Dec 2026, 09:31:44 UTC',
      event: 'recording.uploaded',
      recordingTitle: 'Lecture 6: Consensus and Raft',
      httpLabel: 'timeout',
      durationLabel: '10.0 s',
      triesLabel: '4 of 4',
      status: { kind: 'failed', label: 'Failed' },
      canRedeliver: true,
    },
    {
      id: 'msg_7Tc1Nd4Ye9Kf2Vb6',
      timeLabel: '2 Dec 2026, 14:10:03 UTC',
      event: 'webhook.test',
      recordingTitle: 'Test recording',
      httpLabel: '200',
      durationLabel: '198 ms',
      triesLabel: '1',
      status: { kind: 'delivered', label: 'Delivered' },
      canRedeliver: true,
    },
    {
      id: 'msg_4Wd2Pq8Hs6Jn1Zc9',
      timeLabel: '1 Dec 2026, 08:41:30 UTC',
      event: 'recording.uploaded',
      recordingTitle: 'Voice note: contractor list',
      httpLabel: '–',
      durationLabel: '–',
      triesLabel: '0',
      status: { kind: 'skipped', label: 'Skipped · opted out' },
      canRedeliver: false,
    },
  ],
  shownLabel: 'Showing 6 of 6',
  next: null,
};

// Settings › Storage for a small server: 41 recordings, audio kept until its recording is deleted.
export const ADMIN_STORAGE: Storage = {
  audioLabel: '1.4 GB',
  recordings: 41,
  freeLabel: '212 GB free',
  retentionLabel: 'Audio is kept until its recording is deleted',
};

// Settings › Agents: Claude connected on Wednesday 2 December and used this morning, Cursor connected a month ago and expired.
export const AGENTS: AgentsView = {
  mcpUrl: 'https://scribe.example.com/mcp',
  enabled: true,
  canSwitch: true,
  summaryLabel: 'Claude used today 10:41',
  agents: [
    {
      id: '7c1e9a52-3b84-4d6f-a0e1-52f8c4b97d13',
      name: 'Claude',
      site: 'claude.ai',
      connectedLabel: 'Wed 2 Dec',
      lastUsedLabel: 'Today 10:41',
      status: 'active',
      canRename: true,
    },
    {
      id: 'e4a86b10-9d27-4c35-8f1a-0b6d3e72c948',
      name: 'Cursor',
      site: 'cursor.com',
      connectedLabel: 'Mon 2 Nov',
      lastUsedLabel: 'Not used yet',
      status: 'expired',
      canRename: false,
    },
  ],
};

export const CONSENT_READY: ConsentView = {
  state: 'ready',
  clientName: 'Claude',
  clientSite: 'claude.ai',
  returnsTo: 'claude.ai',
  renameRequested: true,
  signInUrl: null,
  signedInAs: { name: 'Alex Morgan', email: 'alex@example.com', photoUrl: null },
  deniedUrl: null,
};

const WEEKLY = '/recordings/3b8f6c2e-91d4-4e07-a5c3-2f0e7d1a4b01';
export const AGENT_ACTIVITY: ActivityPage = {
  agents: [
    { id: AGENTS.agents[0].id, name: 'Claude' },
    { id: AGENTS.agents[1].id, name: 'Cursor' },
  ],
  rows: [
    {
      id: '0b3d5f71-2a94-4e68-b1c0-9d7e3a5f8c26',
      whenLabel: 'Today 10:44',
      agentName: 'Claude',
      tool: 'search_recordings',
      onLabel: '"release candidate" · 2 found',
      result: 'ok',
      resultLabel: 'OK',
      recordingUrl: null,
    },
    {
      id: '5d8f1a36-7c20-4b94-a3e5-1f6b8c0d2e47',
      whenLabel: 'Today 10:41',
      agentName: 'Claude',
      tool: 'get_transcript',
      onLabel: 'Weekly planning · 0:00 to 31:55',
      result: 'ok',
      resultLabel: 'OK',
      recordingUrl: WEEKLY,
    },
    {
      id: 'a91c4e07-6b35-4f82-8d1a-3e5c7f9b0d64',
      whenLabel: 'Today 10:40',
      agentName: 'Claude',
      tool: 'rename_recording',
      onLabel: 'Weekly sync → Weekly planning',
      result: 'notAllowed',
      resultLabel: 'Not allowed',
      recordingUrl: WEEKLY,
    },
    {
      id: 'c27e8b50-1d49-4a63-9f0c-6a4d2e8b1f95',
      whenLabel: 'Yesterday 16:02',
      agentName: 'Claude',
      tool: 'get_recording',
      onLabel: 'A recording that is gone',
      result: 'notFound',
      resultLabel: 'Not found',
      recordingUrl: null,
    },
  ],
  nextCursor: null,
};
