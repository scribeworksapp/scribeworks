import type { TranscriptionApi } from '../core/transcribe/TranscriptionApi';
import { ApiFailure } from '../core/upload/RecordingsApi';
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
  // The phone's client for the server's transcription endpoint.
  api: TranscriptionApi;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function errorCode(body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: unknown };
    return typeof parsed.error === 'string' ? parsed.error : '';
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
export function createServerDecoder({ api, sleep = defaultSleep }: ServerDecoderDeps): Decoder {
  let released = false;

  async function once(body: string): Promise<{ status: number; body: string }> {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), REQUEST_TIMEOUT_MS);
    try {
      return await api.transcribe(body, stop.signal);
    } finally {
      clearTimeout(timer);
    }
  }

  // One request, retried on a dropped connection, a timeout, 429, 5xx and a provider that is briefly down; a refusal is final.
  async function request(samples: Float32Array, hint: string) {
    const body = JSON.stringify({
      input_audio: { data: toBase64(encodeWav(samples, SAMPLE_RATE)), format: 'wav' },
      ...(hint !== '' && { language: hint }),
    });
    let last = 'no answer';
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      if (attempt > 0) await sleep(BACKOFF_MS[attempt - 1]!);
      if (released) throw new Error('The decoder was released.');
      let answer: { status: number; body: string };
      try {
        answer = await once(body);
      } catch (error) {
        if (error instanceof ApiFailure && error.kind === 'unauthorized') {
          throw new ServerSpeechError('Sign in to your server to use its speech model.', 'signin');
        }
        last = 'no connection';
        continue;
      }
      if (answer.status >= 200 && answer.status < 300) {
        const json = JSON.parse(answer.body) as { text?: unknown; language?: unknown };
        return { text: typeof json.text === 'string' ? json.text.trim() : '', lang: json.language };
      }
      if (answer.status === 401 || answer.status === 403) {
        throw new ServerSpeechError(
          'Sign in to your server again to use its speech model.',
          'signin',
        );
      }
      const code = errorCode(answer.body);
      if (answer.status === 409) {
        throw new ServerSpeechError(
          'Your server has no speech model yet. An admin sets one in Settings › AI.',
          'not_set_up',
        );
      }
      if (providerTexts[code]) throw new ServerSpeechError(providerTexts[code], 'provider');
      if (answer.status === 408 || answer.status === 429 || answer.status >= 500) {
        last = `HTTP ${answer.status}`;
        continue;
      }
      throw new ServerSpeechError(
        `Your server refused the audio (HTTP ${answer.status}).`,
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
