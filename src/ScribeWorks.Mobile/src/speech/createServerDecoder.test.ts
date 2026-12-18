import { describe, expect, it } from 'vitest';
import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { Session, SessionStore } from '../core/session/SessionStore';
import { createServerDecoder, ServerSpeechError } from './createServerDecoder';
import { createHttpTranscriptionApi } from './httpTranscriptionApi';

interface Call {
  url: string;
  headers: Record<string, string>;
  body: { input_audio: { data: string; format: string }; language?: string };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// A fetch that answers from a queue and records what it was asked. A queued Error is a dropped connection.
function server(answers: (Response | Error)[]) {
  const calls: Call[] = [];
  const fetchIt = (async (url: string, init: RequestInit) => {
    calls.push({
      url,
      headers: init.headers as Record<string, string>,
      body: JSON.parse(init.body as string) as Call['body'],
    });
    const next = answers.shift() ?? new Error('no more answers');
    if (next instanceof Error) throw next;
    return next;
  }) as unknown as typeof fetch;
  return { calls, fetchIt };
}

const phrase = new Float32Array(1600).fill(0.1);

function sessionAt(serverUrl: string | null): SessionStore {
  const session = serverUrl
    ? ({ serverUrl, secret: 's', deviceId: 'd', me: {} } as unknown as Session)
    : null;
  return {
    get: () => session,
    set: async () => {},
    clear: async () => {},
    subscribe: () => () => {},
  };
}

const authHeaders: AuthHeaderSource = {
  headers: async () => ({ Authorization: 'Bearer device-token' }),
  cachedHeaders: () => ({ Authorization: 'Bearer device-token' }),
};

function decoderOn(
  answers: (Response | Error)[],
  serverUrl: string | null = 'https://scribe.test/',
) {
  const { calls, fetchIt } = server(answers);
  const sleeps: number[] = [];
  const decoder = createServerDecoder({
    api: createHttpTranscriptionApi(sessionAt(serverUrl), { fetch: fetchIt }, authHeaders),
    sleep: async (ms) => void sleeps.push(ms),
  });
  return { decoder, calls, sleeps };
}

describe('createServerDecoder', () => {
  it("sends the phrase as WAV in JSON to the server's transcription endpoint, signed in", async () => {
    const { decoder, calls } = decoderOn([json(200, { text: ' hello there ', language: 'en' })]);
    const decoded = await decoder.decode(phrase, ['en']);
    expect(decoded.text).toBe('hello there');
    expect(decoded.language).toBe('en');
    const [call] = calls;
    expect(call.url).toBe('https://scribe.test/api/app/transcriptions');
    expect(call.headers.Authorization).toBe('Bearer device-token');
    expect(call.headers['Content-Type']).toBe('application/json');
    expect(call.body.input_audio.format).toBe('wav');
    expect(Buffer.from(call.body.input_audio.data, 'base64').subarray(0, 4).toString()).toBe(
      'RIFF',
    );
    expect(call.body.language).toBe('en');
  });

  it('gives no hint with several languages on, and decodes again in the first when the heard one is off', async () => {
    const { decoder, calls } = decoderOn([
      json(200, { text: 'bonjour', language: 'french' }),
      json(200, { text: 'hello', language: 'english' }),
    ]);
    const decoded = await decoder.decode(phrase, ['en', 'th']);
    expect(calls).toHaveLength(2);
    expect(calls[0].body.language).toBeUndefined();
    expect(calls[1].body.language).toBe('en');
    expect(decoded).toMatchObject({ text: 'hello', language: 'en' });
  });

  it('asks the person to sign in when signed out, without calling the server', async () => {
    const { decoder, calls } = decoderOn([], null);
    await expect(decoder.decode(phrase, ['en'])).rejects.toMatchObject({ kind: 'signin' });
    expect(calls).toHaveLength(0);
  });

  it('asks the person to sign in again on a 401, without retrying', async () => {
    const { decoder, calls } = decoderOn([json(401, {})]);
    await expect(decoder.decode(phrase, ['en'])).rejects.toMatchObject({ kind: 'signin' });
    expect(calls).toHaveLength(1);
  });

  it('says the server has no speech model on a 409, without retrying', async () => {
    const { decoder, calls } = decoderOn([json(409, { error: 'transcription_not_set_up' })]);
    const failure = await decoder.decode(phrase, ['en']).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ServerSpeechError);
    expect(failure).toMatchObject({ kind: 'not_set_up' });
    expect((failure as Error).message).toMatch(/no speech model yet/);
    expect(calls).toHaveLength(1);
  });

  it.each([
    ['provider_key', /turned down your server's key/],
    ['provider_credit', /no credit left/],
  ])("names the provider's problem for %s, without retrying", async (error, message) => {
    const { decoder, calls } = decoderOn([json(502, { error })]);
    const failure = await decoder.decode(phrase, ['en']).catch((caught: unknown) => caught);
    expect(failure).toMatchObject({ kind: 'provider' });
    expect((failure as Error).message).toMatch(message);
    expect(calls).toHaveLength(1);
  });

  it('retries a busy or briefly failing provider, with a pause, and then answers', async () => {
    const { decoder, calls, sleeps } = decoderOn([
      json(429, { error: 'provider_busy' }),
      json(502, { error: 'provider_error' }),
      json(200, { text: 'ok', language: 'en' }),
    ]);
    const decoded = await decoder.decode(phrase, ['en']);
    expect(decoded.text).toBe('ok');
    expect(calls).toHaveLength(3);
    expect(sleeps).toEqual([1000, 2000]);
  });

  it('retries a dropped connection three times in all, then says it could not reach the server', async () => {
    const { decoder, calls } = decoderOn([new Error('x'), new Error('x'), new Error('x')]);
    await expect(decoder.decode(phrase, ['en'])).rejects.toMatchObject({ kind: 'unreachable' });
    expect(calls).toHaveLength(3);
  });

  it('refuses a bad request outright', async () => {
    const { decoder, calls } = decoderOn([json(400, { error: 'invalid_audio' })]);
    await expect(decoder.decode(phrase, ['en'])).rejects.toMatchObject({ kind: 'refused' });
    expect(calls).toHaveLength(1);
  });

  it('does not decode after it is released', async () => {
    const { decoder, calls } = decoderOn([json(200, { text: 'x', language: 'en' })]);
    await decoder.release();
    await expect(decoder.decode(phrase, ['en'])).rejects.toThrow(/released/);
    expect(calls).toHaveLength(0);
  });
});
