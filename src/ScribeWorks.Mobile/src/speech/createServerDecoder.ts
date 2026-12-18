import { appUrl } from '../upload/appUrl';
import { createCloudDecoder } from './cloudDecoder';
import type { Decoder } from './types';
import { encodeWav, toBase64 } from './wav';

const SAMPLE_RATE = 16000;
// One request is one phrase of at most 15 s. The server waits up to two minutes on its provider, so allow for one slow answer.
const REQUEST_TIMEOUT_MS = 60_000;
const ATTEMPTS = 3;
const BACKOFF_MS = [1000, 2000];

// The words a refusal from the server ends in. `kind` lets the screen and the pipeline tell a signed-out phone from a server
// that has no speech model, and both from a speech provider that is down.
export class ServerSpeechError extends Error {
  constructor(
    message: string,
    readonly kind: 'signin' | 'not_set_up' | 'provider' | 'refused' | 'unreachable',
  ) {
    super(message);
    this.name = 'ServerSpeechError';
  }
}

export interface ServerDecoderDeps {
  // The signed-in server's address, or null when signed out.
  serverUrl: () => string | null;
  // The headers that sign the next call (the same ones every other call to the server uses).
  headers: () => Promise<Record<string, string>>;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function errorCode(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown };
    return typeof body.error === 'string' ? body.error : '';
  } catch {
    return '';
  }
}

// The provider-level codes the server's POST /api/transcriptions answers with in a 502, and what each means to the person.
const providerTexts: Record<string, string> = {
  provider_key:
    "The speech provider turned down your server's key. Ask an admin to check it in Settings › AI.",
  provider_credit: "The speech provider's account has no credit left. Ask an admin to add some.",
};

// A decoder that sends each phrase to the server's own speech model (Settings › AI › Transcription) as a WAV file in JSON.
// The audio goes to the server and on to the provider an admin chose; the server keeps none of it.
export function createServerDecoder({
  serverUrl,
  headers,
  fetch: fetchIt = fetch,
  sleep = defaultSleep,
}: ServerDecoderDeps): Decoder {
  let released = false;

  async function once(url: string, body: string): Promise<Response> {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), REQUEST_TIMEOUT_MS);
    try {
      return await fetchIt(url, {
        method: 'POST',
        headers: { ...(await headers()), 'Content-Type': 'application/json' },
        body,
        signal: stop.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  // One request, retried on a dropped connection, a timeout, 429, 5xx and a provider that is briefly down; a refusal is final.
  async function request(samples: Float32Array, hint: string) {
    const base = serverUrl();
    if (!base)
      throw new ServerSpeechError('Sign in to your server to use its speech model.', 'signin');
    const url = appUrl(base, '/api/transcriptions');
    const body = JSON.stringify({
      input_audio: { data: toBase64(encodeWav(samples, SAMPLE_RATE)), format: 'wav' },
      ...(hint !== '' && { language: hint }),
    });
    let last = 'no answer';
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      if (attempt > 0) await sleep(BACKOFF_MS[attempt - 1]!);
      if (released) throw new Error('The decoder was released.');
      let response: Response;
      try {
        response = await once(url, body);
      } catch {
        last = 'no connection';
        continue;
      }
      if (response.ok) {
        const json = (await response.json()) as { text?: unknown; language?: unknown };
        return { text: typeof json.text === 'string' ? json.text.trim() : '', lang: json.language };
      }
      if (response.status === 401 || response.status === 403) {
        throw new ServerSpeechError(
          'Sign in to your server again to use its speech model.',
          'signin',
        );
      }
      const code = await errorCode(response);
      if (response.status === 409) {
        throw new ServerSpeechError(
          'Your server has no speech model yet. An admin sets one in Settings › AI.',
          'not_set_up',
        );
      }
      if (providerTexts[code]) throw new ServerSpeechError(providerTexts[code], 'provider');
      if (response.status === 408 || response.status === 429 || response.status >= 500) {
        last = `HTTP ${response.status}`;
        continue;
      }
      throw new ServerSpeechError(
        `Your server refused the audio (HTTP ${response.status}).`,
        'refused',
      );
    }
    throw new ServerSpeechError(
      `Couldn't reach your server's speech model (${last}). Check the connection and try again.`,
      'unreachable',
    );
  }

  return createCloudDecoder({
    modelId: 'server',
    request,
    release: () => {
      released = true;
    },
  });
}
