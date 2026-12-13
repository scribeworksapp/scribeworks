// Sample data for the admin pictures: the people list, sign-in, AI providers, usage, webhooks and storage.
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
