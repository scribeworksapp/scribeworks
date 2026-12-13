// Sample data for the admin pictures: the people list, sign-in, AI providers, usage, webhooks and storage.
import type { AiSettingsView } from '../../src/api/aiTypes';
import type { UsageView } from '../../src/api/usageTypes';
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
    { path: '/api/hooks/fetch', why: 'Webhook receivers fetch a payload with the token in their delivery' },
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
    { name: 'issuer_audience', label: 'Issuer and audience', outcome: 'passed', detail: 'Both match' },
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
    { name: 'issuer_audience', label: 'Issuer and audience', outcome: 'passed', detail: 'Both match' },
    { name: 'expiry', label: 'Expiry', outcome: 'failed', detail: 'Token expired 3 min ago' },
    { name: 'email', label: 'Email', outcome: 'not_checked', detail: 'Not checked' },
    { name: 'name', label: 'Name', outcome: 'not_checked', detail: 'Not checked' },
  ],
  problem: {
    title: 'Token expired 3 min ago',
    advice: 'Sign in through the proxy again. If it keeps happening, check the clocks on the proxy and on this server.',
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
    { title: "Cost on the server's keys", value: '$1.10', note: '1 to 3 Dec · OpenRouter reported' },
    { title: 'Tokens', value: '1.48M', note: 'in and out, all providers' },
    { title: 'Ran locally', value: '57%', note: 'of tokens · free' },
    { title: 'Recordings processed', value: '41', note: '1 used a fallback' },
  ],
  byTask: [
    { label: 'Summary', detail: 'Haiku 5.5', where: 'cloud', tokensLabel: '420k', costLabel: '$0.98' },
    { label: 'Clean-up', detail: 'qwen3:14b', where: 'local', tokensLabel: '1.05M', costLabel: 'free' },
    { label: 'Tests and regenerates', detail: 'Any model', where: 'cloud', tokensLabel: '12,000', costLabel: '$0.12' },
  ],
  byPerson: [
    { name: 'Alex Morgan', recordings: 18, tokensLabel: '640k', costLabel: '$0.52' },
    { name: 'Priya Nair', recordings: 14, tokensLabel: '510k', costLabel: '$0.38' },
    { name: 'Sam Lee', recordings: 9, tokensLabel: '330k', costLabel: '$0.20' },
  ],
  footnote:
    'Cost is what each provider reported per call. Local models report tokens only. Custom endpoints show cost only if you entered prices.',
};
