import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ExchangeError, exchangeCode, parseExchangeResponse } from './exchange';

const golden: unknown = JSON.parse(
  readFileSync(
    new URL('../../../contracts/device-sign-in/exchange-response.json', import.meta.url),
    'utf8',
  ),
);

describe('exchange', () => {
  it('parses golden response', () => {
    const session = parseExchangeResponse('https://scribe.example', golden);

    expect(session).toEqual({
      serverUrl: 'https://scribe.example',
      secret: 'swd_k3Jx9Qm1v2LkT0aRz5nYwHc3dEoPuJ7sXgAbCdEfGhI',
      deviceId: '5e7b0c34-1a2d-4f68-9c03-b8d4e6a1f257',
      me: (golden as { me: unknown }).me,
    });
  });

  it('exchange posts to /api/app/auth/device-sessions/exchange and parses the 201', async () => {
    const calls: { url: string; body: unknown }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(init.body as string) });
      return new Response(JSON.stringify(golden), { status: 201 });
    }) as unknown as typeof fetch;

    const session = await exchangeCode(fake, 'https://scribe.example', 'c0de', 'v3rifier');

    expect(calls).toEqual([
      {
        url: 'https://scribe.example/api/app/auth/device-sessions/exchange',
        body: { code: 'c0de', verifier: 'v3rifier' },
      },
    ]);
    expect(session.deviceId).toBe('5e7b0c34-1a2d-4f68-9c03-b8d4e6a1f257');
  });

  it('a refusal carries the server code', async () => {
    const fake = (async () =>
      new Response(JSON.stringify({ error: 'sign_in_expired' }), {
        status: 400,
      })) as unknown as typeof fetch;

    await expect(exchangeCode(fake, 'https://scribe.example', 'c', 'v')).rejects.toMatchObject({
      code: 'sign_in_expired',
    });
  });

  it('an account state it has never seen signs in as unknown, without admin rights', () => {
    const body = golden as { me: Record<string, unknown> };
    const session = parseExchangeResponse('https://s', {
      ...body,
      me: { ...body.me, state: 'suspended', isAdmin: true },
    });

    expect(session.me).toMatchObject({ state: 'unknown', isAdmin: false });
  });

  it('an account with no state is still refused', () => {
    const body = golden as { me: Record<string, unknown> };
    expect(() =>
      parseExchangeResponse('https://s', { ...body, me: { ...body.me, state: null } }),
    ).toThrow(ExchangeError);
  });

  it('a body off the contract is an error, not a session', () => {
    expect(() => parseExchangeResponse('https://s', { secret: 'x' })).toThrow(ExchangeError);
  });

  it('merges extra headers and keeps Content-Type', async () => {
    const calls: { headers: HeadersInit }[] = [];
    const fake = (async (_url: string, init: RequestInit) => {
      calls.push({ headers: init.headers ?? {} });
      return new Response(JSON.stringify(golden), { status: 201 });
    }) as unknown as typeof fetch;

    await exchangeCode(fake, 'https://scribe.example', 'c0de', 'v3rifier', {
      Authorization: 'Bearer entra',
    });

    expect(calls[0]?.headers).toMatchObject({
      'Content-Type': 'application/json',
      Authorization: 'Bearer entra',
    });
  });

  it('Content-Type wins when extraHeaders also sets it', async () => {
    const calls: { headers: HeadersInit }[] = [];
    const fake = (async (_url: string, init: RequestInit) => {
      calls.push({ headers: init.headers ?? {} });
      return new Response(JSON.stringify(golden), { status: 201 });
    }) as unknown as typeof fetch;

    await exchangeCode(fake, 'https://scribe.example', 'c0de', 'v3rifier', {
      'Content-Type': 'text/plain',
      Authorization: 'Bearer entra',
    });

    expect(calls[0]?.headers).toMatchObject({
      'Content-Type': 'application/json',
      Authorization: 'Bearer entra',
    });
  });

  it('exchangeCode sends it', async () => {
    const calls: { headers: HeadersInit }[] = [];
    const fake = (async (_url: string, init: RequestInit) => {
      calls.push({ headers: init.headers ?? {} });
      return new Response(JSON.stringify(golden), { status: 201 });
    }) as unknown as typeof fetch;

    await exchangeCode(fake, 'https://scribe.example', 'c0de', 'v3rifier', {
      'X-App-Version': '0.0.52',
    });

    expect(calls[0]?.headers).toMatchObject({ 'X-App-Version': '0.0.52' });
  });
});
