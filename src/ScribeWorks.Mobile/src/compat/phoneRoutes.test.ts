import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { Session, SessionStore } from '../core/session/SessionStore';
import { exchangeCode } from '../signIn/exchange';
import { probeServer } from '../signIn/handoff';
import type { HttpPorts } from '../upload/httpRecordingsApi';
import { createPhoneClients } from './phoneClients';

// K1/K2/K6: every call the phone makes is an operation of the phone document, and every operation of the document is
// called by something. The clients are driven through recording ports, so this reads what is really sent.

const ORIGIN = 'https://scribe.example';
const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'patch', 'head', 'options'];

export interface Call {
  caller: string;
  method: string;
  path: string;
}

interface Operation {
  method: string;
  path: string;
  segments: string[];
}

function documentOperations(): Operation[] {
  const document = JSON.parse(
    readFileSync(new URL('../../../contracts/openapi-phone.json', import.meta.url), 'utf8'),
  ) as { paths: Record<string, Record<string, unknown>> };
  const operations: Operation[] = [];
  for (const [path, item] of Object.entries(document.paths)) {
    for (const method of Object.keys(item).filter((key) => HTTP_METHODS.includes(key))) {
      operations.push({ method: method.toUpperCase(), path, segments: path.split('/') });
    }
  }
  return operations;
}

const isParameter = (segment: string) => segment.startsWith('{') && segment.endsWith('}');

// The operation a call is, or null. A literal segment beats a {parameter}, so /vocabulary/phone is not /vocabulary/{id}.
export function matchOperation(
  operations: Operation[],
  call: { method: string; path: string },
): Operation | null {
  const segments = call.path.split('/');
  const matches = operations.filter(
    (operation) =>
      operation.method === call.method &&
      operation.segments.length === segments.length &&
      operation.segments.every(
        (segment, index) => isParameter(segment) || segment === segments[index],
      ),
  );
  matches.sort(
    (a, b) => a.segments.filter(isParameter).length - b.segments.filter(isParameter).length,
  );
  return matches[0] ?? null;
}

// What the document does not have, one line per call, naming the method and the path.
export function callsOutsideDocument(operations: Operation[], calls: Call[]): string[] {
  return calls
    .filter((call) => matchOperation(operations, call) === null)
    .map(
      (call) =>
        `${call.method} ${call.path} (called by ${call.caller}) is not an operation of the phone document`,
    );
}

function toDocumentPath(url: string): string {
  const path = new URL(url).pathname;
  return path.startsWith('/api/app/') ? `/api${path.slice('/api/app'.length)}` : path;
}

const session: Session = {
  serverUrl: ORIGIN,
  secret: 'swd_secret',
  deviceId: 'device-1',
  me: { signedIn: true, state: 'approved' } as unknown as Session['me'],
};
const sessionStore: SessionStore = {
  get: () => session,
  set: async () => undefined,
  clear: async () => undefined,
  subscribe: () => () => undefined,
};
const authHeaders: AuthHeaderSource = {
  headers: async () => ({ Authorization: 'Bearer swd_secret' }),
  cachedHeaders: () => ({ Authorization: 'Bearer swd_secret' }),
};

const speakersBlock = {
  engine: 'engine',
  expected: null,
  count: 1,
  names: [],
  turns: [],
  owner: null,
};
const term = { writeAs: 'Word', heardAs: ['word'], note: null };

// Sample arguments for every method, by "client.method". A method added to a client needs a line here.
const samples: Record<string, unknown[]> = {
  'transcription.getOptions': [],
  'transcription.giveConsent': ['6f1d3c52-a8e4-4b0f-9a7d-2b6c1e5f4a30'],
  'transcription.transcribeOnServer': ['rec-1', 'local/whisper-large-v3-turbo-int8'],
  'improveTranscription.get': [],
  'improveTranscription.set': [true],
  'recordings.createRecording': [
    {
      sourceKind: 'phone',
      sourceName: 'Phone',
      externalId: 'e1',
      title: 'Title',
      recordedAt: '2026-01-01T00:00:00Z',
      durationMs: 1000,
      phoneName: 'Phone',
      language: 'en',
      engine: 'engine',
      segments: [],
      sendToWebhooks: false,
    },
  ],
  'recordings.putPhoneSpeakers': [
    'rec-1',
    { phoneName: 'Phone', speakers: speakersBlock, segments: [] },
  ],
  'recordings.replaceTranscript': [
    'rec-1',
    {
      phoneName: 'Phone',
      language: 'en',
      engine: 'engine',
      transcribedAt: '2026-01-01T00:00:00Z',
      languages: [],
      segments: [],
    },
  ],
  'recordings.putAudio': ['rec-1', 'file:///audio.m4a', 'audio/mp4'],
  'recordings.me': [],
  'recordings.getSummary': ['rec-1'],
  'recordings.listMine': [],
  'recordings.listShared': [],
  'recordings.getRecording': ['rec-1'],
  'recordings.audioSource': ['rec-1'],
  'recordings.getCleanup': ['rec-1'],
  'recordings.startCleanup': ['rec-1', {}],
  'recordings.getPhoneVocabulary': [],
  'recordings.addTerm': [
    { ...term, list: 'mine', source: 'manual', fromRecordingId: null, cleanUpRecordingIds: [] },
  ],
  'recordings.updateTerm': ['term-1', term],
  'recordings.getAffected': [['word']],
  'recordings.getCleanupSettings': [],
  'recordings.putCleanupSettings': [{ autoCleanUp: true }],
  'speakers.get': ['rec-1'],
  'speakers.name': ['rec-1', 'speaker-1', 'Ada'],
  'speakers.identify': ['rec-1', { keepFixes: true, expectedSpeakers: null }],
  'speakers.names': ['Ad'],
  'voiceProfile.page': [],
  'voiceProfile.consent': [
    { version: '1', agreed: true, signedName: 'Ada', locale: 'en', client: 'app' },
  ],
  'voiceProfile.chunk': ['consent-1', 1, 'file:///chunk.wav', 'audio/wav'],
  'voiceProfile.create': ['consent-1'],
  'voiceProfile.test': ['file:///test.wav', 'audio/wav'],
  'voiceProfile.remove': [true],
  'voiceProfile.signShared': [
    {
      version: 'shared-1',
      agreed: true,
      livesOutside: true,
      signedName: 'Ada',
      locale: 'en',
      client: 'app',
    },
  ],
  'voiceProfile.ownOnly': [true],
  'voiceProfile.phoneProfile': [null],
  'ai.getAiSettings': [],
  'ai.getRecordingAi': ['rec-1'],
  'adminSetup.setup': [],
  'adminSetup.signUp': [],
  'adminSetup.setSignUp': [{ mode: 'approval', allowedDomains: [] }],
  'adminSetup.quickAiSetup': [
    { kind: 'local', apiKey: null, baseUrl: 'http://localhost:1234', denyDataCollection: true },
  ],
  'agents.get': [],
  'webhooks.summary': [],
  'webhooks.setSendToWebhooks': ['rec-1', true],
  'account.options': [],
  'account.devices': [],
  'account.endThisSession': [],
};

type Method = (...args: unknown[]) => unknown;

async function recordPhoneCalls(): Promise<Call[]> {
  let caller = '';
  const calls: Call[] = [];
  const record = (url: string, method: string | undefined) =>
    calls.push({ caller, method: method ?? 'GET', path: toDocumentPath(url) });
  const ports: HttpPorts = {
    fetch: (async (url: string, init?: RequestInit) => {
      record(url, init?.method);
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch,
    uploadFile: async (url, _uri, options) => {
      record(url, options.method);
      return { status: 200, body: '{}' };
    },
  };
  const clients = createPhoneClients(sessionStore, ports, authHeaders) as unknown as Record<
    string,
    Record<string, Method>
  >;
  for (const [clientName, client] of Object.entries(clients)) {
    for (const [methodName, method] of Object.entries(client)) {
      const key = `${clientName}.${methodName}`;
      const args = samples[key];
      if (args === undefined) {
        throw new Error(
          `${key} has no sample arguments: add them to "samples" in phoneRoutes.test.ts so its call is checked against the document`,
        );
      }
      caller = key;
      const before = calls.length;
      try {
        const result = method(...args);
        // audioSource hands the address to the player instead of calling it.
        if (key === 'recordings.audioSource') {
          const { uri } = result as { uri: string };
          record(uri, 'GET');
        } else {
          await result;
        }
      } catch {
        // The empty reply may not parse; the request is already recorded.
      }
      if (calls.length === before) {
        throw new Error(`${key} made no call: it failed before reaching the ports`);
      }
    }
  }
  const plainFetch = ports.fetch;
  caller = 'signIn.exchangeCode';
  await exchangeCode(plainFetch, ORIGIN, 'code', 'verifier').catch(() => undefined);
  caller = 'signIn.probeServer';
  await probeServer(plainFetch, ORIGIN).catch(() => undefined);
  return calls;
}

describe('phone routes', () => {
  const operations = documentOperations();

  it('every client call is an operation in the document', async () => {
    const calls = await recordPhoneCalls();
    expect(calls.length).toBeGreaterThan(0);
    expect(callsOutsideDocument(operations, calls)).toEqual([]);
  });

  it('every operation is called by a client', async () => {
    const calls = await recordPhoneCalls();
    const called = new Set<Operation>();
    for (const call of calls) {
      const operation = matchOperation(operations, call);
      if (operation) called.add(operation);
    }
    const uncalled = operations
      .filter((operation) => !called.has(operation))
      .map((operation) => `${operation.method} ${operation.path}`);
    expect(uncalled).toEqual([]);
  });

  it('a call outside the document is reported with its method and path', () => {
    const calls: Call[] = [
      { caller: 'madeUp.fetchThing', method: 'POST', path: '/api/made-up/thing' },
      { caller: 'recordings.me', method: 'GET', path: '/api/me' },
    ];
    expect(callsOutsideDocument(operations, calls)).toEqual([
      'POST /api/made-up/thing (called by madeUp.fetchThing) is not an operation of the phone document',
    ]);
  });
});
