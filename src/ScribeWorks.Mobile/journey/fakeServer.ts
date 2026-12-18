import { golden, shapeDiff } from '../src/upload/goldenShape';

// Answers the two calls the shipped steps make, like a server would: the exchange with its golden reply, and /api/me.
export function fakeServer(overrides: Record<string, () => Response> = {}): typeof fetch {
  const routes: Record<string, () => Response> = {
    'POST /api/app/auth/device-sessions/exchange': () =>
      Response.json(golden('device-sign-in/exchange-response.json'), { status: 201 }),
    'GET /api/app/me': () => Response.json(golden('identity/me.json')),
    ...overrides,
  };
  return async (input, init) => {
    const url = new URL(String(input));
    const make = routes[`${init?.method ?? 'GET'} ${url.pathname}`];
    return make ? make() : new Response(null, { status: 404 });
  };
}

export const settings = {
  SCRIBEWORKS_JOURNEY_SERVER: 'https://scribe.example',
  SCRIBEWORKS_JOURNEY_CODE: 'c0de',
  SCRIBEWORKS_JOURNEY_VERIFIER: 'v3rifier',
};

// ---------------------------------------------------------------------------------------------------------------------
// A server that transcribes (K3 to K6). It answers like the real one does, from the goldens, and keeps what it was sent.

interface Offer {
  ref: string;
  name: string;
  cloud: boolean;
  providerId: string | null;
  view: Record<string, unknown>;
}

export type ServerRunState = 'waiting_audio' | 'queued' | 'running' | 'done' | 'failed';

export interface ServerLine {
  startMs: number;
  endMs: number;
  text: string;
}

interface StoredRecording {
  id: string;
  externalId: string;
  title: string;
  durationMs: number;
  hasAudio: boolean;
  run: ServerRunState | null;
  model: string | null;
  note: string | null;
  progressPct: number | null;
  error: string | null;
  lines: ServerLine[];
  language: string | null;
  engine: string | null;
}

export interface SentRequest {
  method: string;
  path: string;
  body: unknown;
}

export interface FakeTranscriptionServer {
  fetch: typeof fetch;
  // The admin's two switches. The offered models are the golden's.
  adminOn: boolean;
  cloudAllowed: boolean;
  // Every request, in order, with its JSON body as it was sent.
  requests: SentRequest[];
  // The audio bytes of each recording, by server id.
  audio: Map<string, Uint8Array>;
  consents: Set<string>;
  // While set, the answer to the person's consent waits for it.
  consentHeld: Promise<void> | null;
  stored(id: string): Readonly<StoredRecording>;
  // The server's runner: takes the job, works on it, ends it with lines or an error.
  run(id: string, progressPct: number): void;
  finish(id: string, lines: ServerLine[]): void;
  // `lines` are what an earlier run left: a run that fails keeps them.
  fail(id: string, error: string, lines?: ServerLine[]): void;
}

const dashed = (id: string) =>
  /^[0-9a-f]{32}$/i.test(id)
    ? `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`
    : id;

function offersOf(): Offer[] {
  const options = golden('transcription/options.json') as { models: Record<string, unknown>[] };
  return options.models.map((view) => {
    const ref = String(view.ref);
    const [kind, provider] = ref.split('/');
    return {
      ref,
      name: String(view.name),
      cloud: kind === 'cloud',
      providerId: kind === 'cloud' && provider ? dashed(provider) : null,
      view,
    };
  });
}

// What the server writes as the engine of its own transcript.
const engineLabel = ({ cloud, ref, view }: Offer) =>
  cloud
    ? `${String(view.providerName)} · ${ref.split('/').slice(2).join('/')}`
    : `sherpa-onnx:${ref.slice('local/'.length)}`;

const NOT_OFFERED_NOTE =
  "Your server's default model is used because the one you picked is no longer offered.";
const CLOUD_OFF_NOTE =
  "Your server's default model is used because cloud speech models are turned off.";
const NO_CONSENT_NOTE =
  "Your server's default model is used because you haven't agreed to send audio to the provider of the one you picked.";

const refShape = /^(local\/[^/]+|cloud\/[0-9a-fA-F]{32}\/.+)$/;

// The media types PUT audio takes.
const audioTypes = ['audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/wav'];

// A journey sends far fewer. Past this the pipeline is going round in circles, which would never let the test time out.
const MOST_REQUESTS = 60;

export function fakeTranscriptionServer(): FakeTranscriptionServer {
  const offers = offersOf();
  const recordings = new Map<string, StoredRecording>();
  const server: FakeTranscriptionServer = {
    adminOn: true,
    cloudAllowed: true,
    requests: [],
    audio: new Map(),
    consents: new Set(),
    consentHeld: null,
    stored(id) {
      const found = recordings.get(id);
      if (!found) throw new Error(`The fake server has no recording ${id}`);
      return found;
    },
    run(id, progressPct) {
      Object.assign(find(id), { run: 'running', progressPct });
    },
    finish(id, lines) {
      const rec = find(id);
      const offer = offers.find((o) => o.ref === rec.model);
      Object.assign(rec, {
        run: 'done',
        progressPct: null,
        error: null,
        lines,
        language: 'en',
        engine: offer ? engineLabel(offer) : 'unknown',
      });
    },
    fail(id, error, lines = []) {
      Object.assign(find(id), { run: 'failed', progressPct: null, error, lines });
    },
    fetch: async (input, init) => {
      const url = new URL(String(input));
      const method = (init?.method ?? 'GET').toUpperCase();
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
      server.requests.push({ method, path: url.pathname, body });
      if (server.requests.length > MOST_REQUESTS) {
        throw new Error(
          `The phone sent more than ${MOST_REQUESTS} requests: it is asking in a loop`,
        );
      }
      const headers = new Headers(init?.headers);
      if (!headers.get('Authorization'))
        return Response.json({ error: 'unauthorized' }, { status: 401 });
      if (url.pathname.endsWith('/consent')) await server.consentHeld;
      if (
        url.pathname.endsWith('/audio') &&
        !audioTypes.includes(headers.get('Content-Type') ?? '')
      ) {
        return Response.json({ error: 'unsupported_media_type' }, { status: 415 });
      }
      return route(method, url.pathname, body, init?.body) ?? new Response(null, { status: 404 });
    },
  };

  function find(id: string): StoredRecording {
    const found = recordings.get(id);
    if (!found) throw new Error(`The fake server has no recording ${id}`);
    return found;
  }

  const conflict = (error: string) => Response.json({ error }, { status: 409 });
  const bad = () => Response.json({ error: 'bad_request' }, { status: 400 });

  // What this person can use: local models while the admin's switch is on, hosted ones also with the cloud switch and
  // their own agreement for the provider.
  function usable(): Offer[] {
    return offers.filter(
      (o) => !o.cloud || (server.cloudAllowed && server.consents.has(o.providerId ?? '')),
    );
  }

  // SpeechModelChoice: the asked model, or the server's default with a note saying why.
  function choose(requested: string | null): { ref: string; note: string | null } | Response {
    if (!server.adminOn) return conflict('server_transcription_off');
    const can = usable();
    const fallback = can.find((o) => !o.cloud) ?? can[0];
    if (!fallback) return conflict('server_transcription_off');
    if (requested === null) return { ref: fallback.ref, note: null };
    if (can.some((o) => o.ref === requested)) return { ref: requested, note: null };
    const blocked = offers.some((o) => o.ref === requested);
    return {
      ref: fallback.ref,
      note: blocked ? (server.cloudAllowed ? NO_CONSENT_NOTE : CLOUD_OFF_NOTE) : NOT_OFFERED_NOTE,
    };
  }

  function optionsView() {
    const golden0 = golden('transcription/options.json') as Record<string, unknown>;
    const off = golden('transcription/options-off.json') as Record<string, unknown>;
    const shown = offers.filter((o) => !o.cloud || server.cloudAllowed);
    if (!server.adminOn || shown.length === 0) return off;
    const picked = choose(null);
    const defaultRef = picked instanceof Response ? null : picked.ref;
    return {
      ...golden0,
      defaultRef,
      models: shown.map((o) => ({
        ...o.view,
        isDefault: o.ref === defaultRef,
        needsConsent: o.cloud && !server.consents.has(o.providerId ?? ''),
      })),
    };
  }

  function statusView(rec: StoredRecording, isOwner = true) {
    const none = (golden('recordings/recording-page.json') as { transcription: object })
      .transcription;
    if (rec.run === null) return none;
    const modelLabel = offers.find((o) => o.ref === rec.model)?.name ?? null;
    const base = {
      ...none,
      state: rec.run,
      modelLabel,
      modelNote: rec.note,
    };
    switch (rec.run) {
      case 'waiting_audio':
        return { ...base, statusLabel: 'Waiting for the audio to reach the server' };
      case 'queued':
        return { ...base, queuePosition: 1, statusLabel: 'Waiting for the server · 1st in line' };
      case 'running':
        return {
          ...base,
          progressPct: rec.progressPct,
          statusLabel: `Transcribing on the server · ${rec.progressPct}%`,
        };
      case 'done':
        return {
          ...base,
          whereLabel: modelLabel ? `Transcribed on the server · ${modelLabel}` : null,
        };
      default:
        return {
          ...base,
          errorLabel: rec.error || 'The server could not transcribe this recording.',
          canRetry: isOwner,
        };
    }
  }

  function pageView(rec: StoredRecording) {
    const page = golden('recordings/recording-page.json') as Record<string, unknown>;
    return {
      ...page,
      id: rec.id,
      title: rec.title,
      durationMs: rec.durationMs,
      words: rec.lines.reduce((n, l) => n + l.text.split(/\s+/).filter(Boolean).length, 0),
      engine: rec.engine,
      language: rec.language,
      audioUrl: rec.hasAudio ? `/api/recordings/${rec.id}/audio` : null,
      segments: rec.lines.map((l, index) => ({
        index,
        startMs: l.startMs,
        endMs: l.endMs,
        timeLabel: '00:00:00',
        text: l.text,
        speakerId: null,
        languageTag: null,
      })),
      transcription: statusView(rec),
    };
  }

  // The server's answer to a request that would put new lines under a running job: only one job at a time.
  const busy = (rec: StoredRecording) => rec.run === 'queued' || rec.run === 'running';

  function route(method: string, path: string, body: unknown, raw: unknown): Response | null {
    const at = path.replace(/^\/api\/app/, '');
    if (method === 'GET' && at === '/settings/transcription') return Response.json(optionsView());
    if (method === 'PUT' && at === '/settings/transcription/consent') {
      if (shapeDiff(body, golden('transcription/consent-request.json')).length > 0) return bad();
      const providerId = (body as { providerId: string }).providerId;
      if (!offers.some((o) => o.providerId === providerId)) {
        return Response.json({ error: 'not_found' }, { status: 404 });
      }
      server.consents.add(providerId);
      return Response.json(optionsView());
    }
    if (method === 'POST' && at === '/recordings') return create(body);

    const match =
      /^\/recordings\/([^/]+)(\/audio|\/transcript|\/transcription|\/summary|\/cleanup)?$/.exec(at);
    if (!match) return null;
    const rec = recordings.get(match[1] ?? '');
    if (!rec) return Response.json({ error: 'not_found' }, { status: 404 });
    const part = match[2];
    if (method === 'GET' && !part) return Response.json(pageView(rec));
    if (method === 'PUT' && part === '/audio') {
      server.audio.set(rec.id, raw instanceof ArrayBuffer ? new Uint8Array(raw) : new Uint8Array());
      rec.hasAudio = true;
      // Only a recording that waits for its audio goes on to the queue.
      if (rec.run === 'waiting_audio') rec.run = 'queued';
      return new Response(null, { status: 204 });
    }
    // A recording with no summary and no clean-up yet.
    if (method === 'GET' && part === '/summary') {
      return Response.json(golden('summaries/summary-card-none.json'));
    }
    if (method === 'GET' && part === '/cleanup') {
      return Response.json(golden('cleanup/cleanup-none.json'));
    }
    if (method === 'POST' && part === '/transcription') return again(rec, body);
    if (method === 'PUT' && part === '/transcript') return replace(rec, body);
    return null;
  }

  function create(body: unknown): Response {
    const request = body as {
      externalId: string;
      title: string;
      durationMs: number;
      segments: { startMs: number; endMs: number; text: string }[];
      speakers?: unknown;
      language?: string | null;
      engine?: string | null;
      transcribeOn?: { where: string; model: string };
    };
    const asked = request.transcribeOn;
    if (asked) {
      if (
        request.segments.length > 0 ||
        request.speakers != null ||
        asked.where !== 'server' ||
        !refShape.test(asked.model)
      ) {
        return bad();
      }
    }
    const existing = [...recordings.values()].find((r) => r.externalId === request.externalId);
    if (existing) return Response.json({ id: existing.id, hasAudio: existing.hasAudio });
    const pick = asked ? choose(asked.model) : null;
    if (pick instanceof Response) return pick;
    const id = `0b6f3a52-6c1e-4d0b-9a77-${String(recordings.size + 1).padStart(12, '0')}`;
    recordings.set(id, {
      id,
      externalId: request.externalId,
      title: request.title,
      durationMs: request.durationMs,
      hasAudio: false,
      run: pick ? 'waiting_audio' : null,
      model: pick?.ref ?? null,
      note: pick?.note ?? null,
      progressPct: null,
      error: null,
      lines: pick ? [] : request.segments,
      language: pick ? null : (request.language ?? null),
      engine: pick ? null : (request.engine ?? null),
    });
    return Response.json({ id, hasAudio: false }, { status: 201 });
  }

  // POST /api/recordings/{id}/transcription (K4).
  function again(rec: StoredRecording, body: unknown): Response {
    if (shapeDiff(body, golden('recordings/transcribe-on-server-request.json')).length > 0) {
      return bad();
    }
    const asked = (body as { model: string | null }).model;
    if (asked !== null && !refShape.test(asked)) return bad();
    if (!rec.hasAudio) return conflict('no_audio_on_server');
    if (busy(rec)) return conflict('transcript_busy');
    const pick = choose(asked ?? rec.model);
    if (pick instanceof Response) return pick;
    Object.assign(rec, {
      run: 'queued',
      model: pick.ref,
      note: pick.note,
      error: null,
      progressPct: null,
    });
    return Response.json(statusView(rec), { status: 202 });
  }

  // PUT /api/recordings/{id}/transcript (K7): the phone's lines win, and a server job of the recording is over.
  function replace(rec: StoredRecording, body: unknown): Response {
    const request = body as {
      language: string | null;
      engine: string | null;
      segments: ServerLine[];
    };
    // Optional fields may be left out; nothing else may differ from the golden.
    const wrong = shapeDiff(body, golden('recordings/replace-transcript-request.json')).filter(
      (difference) => !difference.endsWith('missing, golden has it'),
    );
    if (wrong.length > 0) return bad();
    rec.lines = request.segments.map(({ startMs, endMs, text }) => ({ startMs, endMs, text }));
    rec.language = request.language;
    rec.engine = request.engine;
    rec.run = null;
    rec.error = null;
    rec.note = null;
    rec.progressPct = null;
    return new Response(null, { status: 204 });
  }

  return server;
}
