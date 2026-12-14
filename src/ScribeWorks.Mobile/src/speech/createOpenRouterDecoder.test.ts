import { describe, expect, it } from 'vitest';
import {
  createOpenRouterDecoder,
  OPENROUTER_TRANSCRIPTIONS_URL,
  OpenRouterError,
} from './createOpenRouterDecoder';

interface Call {
  url: string;
  headers: Record<string, string>;
  body: {
    model: string;
    input_audio: { data: string; format: string };
    response_format: string;
    language?: string;
    provider: { data_collection: string };
  };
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

function decoderOn(answers: (Response | Error)[]) {
  const { calls, fetchIt } = server(answers);
  const sleeps: number[] = [];
  const decoder = createOpenRouterDecoder({
    key: 'sk-or-test',
    model: 'openai/whisper-large-v3',
    fetch: fetchIt,
    sleep: async (ms) => void sleeps.push(ms),
  });
  return { decoder, calls, sleeps };
}

describe('createOpenRouterDecoder', () => {
  it('sends the phrase as WAV to the transcription endpoint with the key, and asks for hosts that keep nothing', async () => {
    const { decoder, calls } = decoderOn([json(200, { text: ' hello there ', language: 'en' })]);
    const decoded = await decoder.decode(phrase, ['en']);
    expect(decoded.text).toBe('hello there');
    expect(decoded.language).toBe('en');
    const [call] = calls;
    expect(call.url).toBe(OPENROUTER_TRANSCRIPTIONS_URL);
    expect(call.headers.Authorization).toBe('Bearer sk-or-test');
    expect(call.body.model).toBe('openai/whisper-large-v3');
    expect(call.body.input_audio.format).toBe('wav');
    expect(Buffer.from(call.body.input_audio.data, 'base64').subarray(0, 4).toString()).toBe(
      'RIFF',
    );
    expect(call.body.provider).toEqual({ data_collection: 'deny' });
  });

  it('gives one language on as the hint, and none or several as no hint', async () => {
    const one = decoderOn([json(200, { text: 'a' })]);
    await one.decoder.decode(phrase, ['th']);
    expect(one.calls[0].body.language).toBe('th');

    const none = decoderOn([json(200, { text: 'a' })]);
    await none.decoder.decode(phrase, []);
    expect(none.calls[0].body).not.toHaveProperty('language');

    const several = decoderOn([json(200, { text: 'a', language: 'en' })]);
    await several.decoder.decode(phrase, ['en', 'th']);
    expect(several.calls[0].body).not.toHaveProperty('language');
  });

  it('gives Cantonese to the host as Chinese', async () => {
    const { decoder, calls } = decoderOn([json(200, { text: 'a', language: 'chinese' })]);
    const decoded = await decoder.decode(phrase, ['yue']);
    expect(calls[0].body.language).toBe('zh');
    expect(decoded.language).toBe('yue');
  });

  it('reads the language as a code or an English name, and drops one the table lacks', async () => {
    const byName = decoderOn([json(200, { text: 'a', language: 'Thai' })]);
    expect((await byName.decoder.decode(phrase, [])).language).toBe('th');
    const unknown = decoderOn([json(200, { text: 'a', language: 'klingon' })]);
    expect((await unknown.decoder.decode(phrase, [])).language).toBe('');
    const missing = decoderOn([json(200, { text: 'a' })]);
    expect((await missing.decoder.decode(phrase, [])).language).toBe('');
  });

  it('decodes a phrase again with the first language when it was heard in one that is off', async () => {
    const { decoder, calls } = decoderOn([
      json(200, { text: 'wrong', language: 'french' }),
      json(200, { text: 'right', language: 'english' }),
    ]);
    const decoded = await decoder.decode(phrase, ['en', 'th']);
    expect(calls).toHaveLength(2);
    expect(calls[1].body.language).toBe('en');
    expect(decoded).toMatchObject({ text: 'right', language: 'en' });
  });

  it('keeps the first answer when the language is one that is on, or when none was reported', async () => {
    const heard = decoderOn([json(200, { text: 'ok', language: 'thai' })]);
    await heard.decoder.decode(phrase, ['en', 'th']);
    expect(heard.calls).toHaveLength(1);
    const silent = decoderOn([json(200, { text: 'ok' })]);
    await silent.decoder.decode(phrase, ['en', 'th']);
    expect(silent.calls).toHaveLength(1);
  });

  it('retries a dropped connection, 429 and 5xx with a pause, then answers', async () => {
    const { decoder, calls, sleeps } = decoderOn([
      new Error('offline'),
      json(503, {}),
      json(200, { text: 'finally' }),
    ]);
    expect((await decoder.decode(phrase, [])).text).toBe('finally');
    expect(calls).toHaveLength(3);
    expect(sleeps).toEqual([1000, 2000]);
  });

  it('gives up after three tries and says it could not reach OpenRouter', async () => {
    const { decoder, calls } = decoderOn([json(429, {}), json(429, {}), json(500, {})]);
    await expect(decoder.decode(phrase, [])).rejects.toMatchObject({
      name: 'OpenRouterError',
      kind: 'unreachable',
      message: expect.stringContaining('HTTP 500') as string,
    });
    expect(calls).toHaveLength(3);
  });

  it('does not retry a refused key, and never puts the key in the message', async () => {
    for (const status of [401, 403]) {
      const { decoder, calls } = decoderOn([json(status, { error: { message: 'bad key' } })]);
      const error = (await decoder.decode(phrase, []).catch((e: unknown) => e)) as OpenRouterError;
      expect(error).toBeInstanceOf(OpenRouterError);
      expect(error.kind).toBe('key');
      expect(error.message).not.toContain('sk-or');
      expect(calls).toHaveLength(1);
    }
  });

  it('says so when the account has no credit', async () => {
    const { decoder } = decoderOn([json(402, {})]);
    await expect(decoder.decode(phrase, [])).rejects.toMatchObject({ kind: 'credit' });
  });

  it('reports what OpenRouter said when it refuses the request', async () => {
    const { decoder, calls } = decoderOn([
      json(404, { error: { message: 'No endpoints found matching your data policy' } }),
    ]);
    await expect(decoder.decode(phrase, [])).rejects.toMatchObject({
      kind: 'refused',
      message:
        'OpenRouter refused the audio (HTTP 404): No endpoints found matching your data policy',
    });
    expect(calls).toHaveLength(1);
  });

  it('stops asking once released', async () => {
    const { decoder, calls } = decoderOn([new Error('offline'), json(200, { text: 'x' })]);
    const pending = decoder.decode(phrase, []);
    await decoder.release();
    await expect(pending).rejects.toThrow('released');
    expect(calls).toHaveLength(1);
  });
});
