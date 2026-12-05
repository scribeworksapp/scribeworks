import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NODE_EXAMPLE } from './verifyExamples';

type Verify = (secret: string, headers: Record<string, string>, body: string) => boolean;

// Runs the page's Node example as written, minus its import and export keyword.
async function load(): Promise<Verify> {
  const crypto = await import('node:crypto');
  const body = NODE_EXAMPLE.replace(/^import .*$/m, '').replace('export function', 'function');
  return new Function('crypto', `${body}\nreturn verify;`)(crypto) as Verify;
}

// H6's rule, worked by hand: v1, + base64(HMAC-SHA256(key, "{id}.{timestamp}.{body}")).
const keyBytes = Buffer.from('0123456789abcdef0123456789abcdef');
const secret = `whsec_${keyBytes.toString('base64')}`;
const id = 'msg_2Q9xV7kRZ4mN8pT1';
const body = '{"type":"transcript.ready"}';
const NOW = new Date('2026-12-05T10:00:00Z');
const ts = String(Math.floor(NOW.getTime() / 1000));
const sign = (key: Buffer, text: string, stamp = ts) =>
  `v1,${createHmac('sha256', key).update(`${id}.${stamp}.${text}`).digest('base64')}`;

describe('verify example', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  const headers = (signature: string, stamp = ts) => ({
    'webhook-id': id,
    'webhook-timestamp': stamp,
    'webhook-signature': signature,
  });

  it('verify example: the Node code accepts a good signature and refuses a changed body', async () => {
    const verify = await load();
    const good = sign(keyBytes, body);

    expect(verify(secret, headers(good), body)).toBe(true);
    expect(verify(secret, headers(good), body + ' ')).toBe(false);
    expect(verify(secret, headers(sign(Buffer.from('another key'), body)), body)).toBe(false);
  });

  it('verify example: the Node code accepts either of two signatures and refuses an old timestamp', async () => {
    const verify = await load();
    const old = sign(Buffer.from('old key'), body);
    const good = sign(keyBytes, body);

    expect(verify(secret, headers(`${old} ${good}`), body)).toBe(true);
    const stale = String(Number(ts) - 301);
    expect(verify(secret, headers(sign(keyBytes, body, stale), stale), body)).toBe(false);
  });
});
