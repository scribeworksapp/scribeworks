import { languages, whisperCode } from '../core/languages/languages';
import type { Decoded, Decoder } from './types';
import { encodeWav, toBase64 } from './wav';

export const OPENROUTER_TRANSCRIPTIONS_URL = 'https://openrouter.ai/api/v1/audio/transcriptions';

const SAMPLE_RATE = 16000;
// One request is one phrase of at most 15 s, so a host that takes longer than this is not going to answer.
const REQUEST_TIMEOUT_MS = 30_000;
const ATTEMPTS = 3;
const BACKOFF_MS = [1000, 2000];

// The words an OpenRouter refusal ends in. `kind` lets the screen and the pipeline tell a bad key from a bad network.
export class OpenRouterError extends Error {
  constructor(
    message: string,
    readonly kind: 'key' | 'credit' | 'refused' | 'unreachable',
  ) {
    super(message);
    this.name = 'OpenRouterError';
  }
}

export interface OpenRouterDecoderDeps {
  key: string;
  // The model's id at OpenRouter, such as "openai/whisper-large-v3".
  model: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

const tableCodes = new Set(languages.map((language) => language.code));
const codeByName = new Map(
  languages.map((language) => [language.name.toLowerCase(), language.code]),
);

// Whisper hosts report the language as a code ("th") or an English name ("thai"). Only a language of the table is kept;
// Chinese counts as Cantonese when Cantonese is on and Chinese isn't, as it does for the on-phone Whisper.
function heardAs(lang: unknown, codes: readonly string[]): string {
  const raw = typeof lang === 'string' ? lang.trim().toLowerCase() : '';
  const code = tableCodes.has(raw) ? raw : (codeByName.get(raw) ?? '');
  return code === 'zh' && codes.includes('yue') && !codes.includes('zh') ? 'yue' : code;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function refusalText(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: { message?: unknown } };
    const message = body.error?.message;
    return typeof message === 'string' ? message.slice(0, 200) : '';
  } catch {
    return '';
  }
}

// A decoder that sends each phrase to OpenRouter's transcription endpoint as a WAV file. The phone has already cut the
// audio into phrases and knows when each one starts, so only the text and, when the host says so, the language come
// back. The key never leaves this call except as the Authorization header to openrouter.ai.
export function createOpenRouterDecoder({
  key,
  model,
  fetch: fetchIt = fetch,
  sleep = defaultSleep,
}: OpenRouterDecoderDeps): Decoder {
  let released = false;

  async function once(body: string): Promise<Response> {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), REQUEST_TIMEOUT_MS);
    try {
      return await fetchIt(OPENROUTER_TRANSCRIPTIONS_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body,
        signal: stop.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  // One request, retried on a dropped connection, a timeout, 429 and 5xx; a refusal is final.
  async function request(samples: Float32Array, hint: string) {
    const body = JSON.stringify({
      model,
      input_audio: { data: toBase64(encodeWav(samples, SAMPLE_RATE)), format: 'wav' },
      response_format: 'verbose_json',
      ...(hint !== '' && { language: hint }),
      // Only hosts that don't collect the audio; OpenRouter answers an error when no host of the model qualifies.
      provider: { data_collection: 'deny' },
    });
    let last = 'no answer';
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      if (attempt > 0) await sleep(BACKOFF_MS[attempt - 1]!);
      if (released) throw new Error('The decoder was released.');
      let response: Response;
      try {
        response = await once(body);
      } catch {
        last = 'no connection';
        continue;
      }
      if (response.ok) {
        const json = (await response.json()) as { text?: unknown; language?: unknown };
        return {
          text: typeof json.text === 'string' ? json.text.trim() : '',
          lang: json.language,
        };
      }
      if (response.status === 401 || response.status === 403) {
        throw new OpenRouterError(
          'OpenRouter did not accept the key. Check it in Settings › Speech model.',
          'key',
        );
      }
      if (response.status === 402) {
        throw new OpenRouterError('The OpenRouter account has no credit left.', 'credit');
      }
      if (response.status === 408 || response.status === 429 || response.status >= 500) {
        last = `HTTP ${response.status}`;
        continue;
      }
      const why = await refusalText(response);
      throw new OpenRouterError(
        `OpenRouter refused the audio (HTTP ${response.status})${why ? `: ${why}` : '.'}`,
        'refused',
      );
    }
    throw new OpenRouterError(
      `Couldn't reach OpenRouter (${last}). Check the connection and try again.`,
      'unreachable',
    );
  }

  return {
    modelId: model,
    async decode(samples, codes): Promise<Decoded> {
      const started = Date.now();
      const hintOf = (code: string | undefined) =>
        code === undefined ? '' : (whisperCode(code) ?? '');
      // One language on is the hint; none or several are detected, as for the on-phone Whisper.
      let hint = codes.length === 1 ? hintOf(codes[0]) : '';
      let result = await request(samples, hint);
      let language = heardAs(result.lang, codes);
      // A phrase heard in a language that isn't on is decoded again with the first one that is.
      if (codes.length > 1 && language !== '' && !codes.includes(language)) {
        hint = hintOf(codes[0]);
        if (hint !== '') {
          result = await request(samples, hint);
          language = heardAs(result.lang, codes) || codes[0]!;
        }
      }
      return { text: result.text, language, ms: Date.now() - started };
    },
    async release() {
      released = true;
    },
  };
}
