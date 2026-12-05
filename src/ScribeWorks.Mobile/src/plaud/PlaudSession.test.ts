import { describe, expect, it } from 'vitest';
import { PlaudSession } from './PlaudSession';
import {
  PlaudAuthTagError,
  PlaudCancelledError,
  PlaudUnlockError,
  UnsupportedProtocolError,
} from './protocol/errors';
import { createFakePlaudDevice, generateAccountKey } from './testing/FakePlaudDevice';
import forge from 'node-forge';

const options = { bindToken: 'user-0123', replyTimeoutMs: 500, writeLimitWaitMs: 1000 };
const sync = (chunk: Uint8Array[]) =>
  chunk.reduce((all, c) => Uint8Array.from([...all, ...c]), new Uint8Array());

async function connected(deviceOptions = {}) {
  const device = createFakePlaudDevice(deviceOptions);
  const session = await PlaudSession.connect(device.link, device.keys, options);
  return { device, session };
}

describe('PlaudSession', () => {
  it('session: unlock with keys then list', async () => {
    const { device, session } = await connected({ raiseWriteLimitAfterMs: 30 });
    expect(session.protocolVersion).toBe(20);
    const list = await session.list();
    expect(list).toEqual(device.recordings.map((r) => ({ id: r.id, size: r.bytes.length })));
  });

  it('session: unlock sends the public key when the device asks for it', async () => {
    const { device, session } = await connected({ askForPublicKey: true });
    expect(await session.list()).toHaveLength(device.recordings.length);
  });

  it('session: wrong keys fail unlock', async () => {
    const device = createFakePlaudDevice();
    const other = forge.pki.rsa.generateKeyPair({ bits: 1024, e: 0x10001 });
    expect(other.publicKey.n.equals(generateAccountKey().publicKey.n)).toBe(false);
    const wrong = {
      ...device.keys,
      accountPrivateKeyPem: forge.pki.privateKeyToPem(other.privateKey),
    };
    await expect(PlaudSession.connect(device.link, wrong, options)).rejects.toBeInstanceOf(
      PlaudUnlockError,
    );
  });

  it('session: a wrong signature gets no session key', async () => {
    const device = createFakePlaudDevice();
    const wrong = { ...device.keys, snSignature: btoa('x'.repeat(256)) };
    await expect(
      PlaudSession.connect(device.link, wrong, { ...options, replyTimeoutMs: 100 }),
    ).rejects.toBeInstanceOf(PlaudUnlockError);
  });

  it('session: protocol 30 is unsupported', async () => {
    const device = createFakePlaudDevice({ protocolVersion: 30 });
    const failure = await PlaudSession.connect(device.link, device.keys, options).catch((e) => e);
    expect(failure).toBeInstanceOf(UnsupportedProtocolError);
    expect(failure.protocolVersion).toBe(30);
  });

  it('session: the wrong bind token is refused', async () => {
    const device = createFakePlaudDevice();
    await expect(
      PlaudSession.connect(device.link, device.keys, { ...options, bindToken: 'someone-else' }),
    ).rejects.toThrow(/status 1/);
  });

  it('download: resumes from offset', async () => {
    const { device, session } = await connected();
    const [first] = device.recordings;
    const got: Uint8Array[] = [];
    const offsets: number[] = [];
    const result = await session.download(first.id, 250, (chunk, offset) => {
      got.push(chunk);
      offsets.push(offset);
    });
    expect(offsets[0]).toBe(250);
    expect(sync(got)).toEqual(first.bytes.subarray(250));
    expect(result).toEqual({ bytes: first.bytes.length, tailCrc: 0xffff });
    expect(device.syncStarts).toEqual([{ id: first.id, start: 250, end: first.bytes.length }]);
  });

  it('download: small write limit still completes', async () => {
    const { device, session } = await connected({
      initialMaxWrite: 20,
      raiseWriteLimitAfterMs: 80,
    });
    const [first] = device.recordings;
    const got: Uint8Array[] = [];
    await session.download(first.id, 0, (chunk) => got.push(chunk));
    expect(sync(got)).toEqual(first.bytes);
    expect(device.droppedWrites).toBe(0);
  });

  it('download: auth tag failure throws', async () => {
    const { device, session } = await connected({ corruptDataPacket: 2 });
    const [first] = device.recordings;
    await expect(session.download(first.id, 0, () => undefined)).rejects.toBeInstanceOf(
      PlaudAuthTagError,
    );
  });

  it('download: abort stops the transfer', async () => {
    const { device, session } = await connected();
    const controller = new AbortController();
    controller.abort();
    await expect(
      session.download(device.recordings[0].id, 0, () => undefined, controller.signal),
    ).rejects.toBeInstanceOf(PlaudCancelledError);
  });

  it('delete: removes from fake device', async () => {
    const { device, session } = await connected();
    const [first, second] = device.recordings;
    await session.delete(first.id);
    expect(device.recordings.map((r) => r.id)).toEqual([second.id]);
    expect(await session.list()).toEqual([{ id: second.id, size: second.bytes.length }]);
    // Only the commands the brief allows: handshake, list, delete (30); never bind or unbind.
    expect(device.commands.every((c) => [1, 26, 28, 29, 30].includes(c))).toBe(true);
    expect(device.commands).toContain(30);
  });
});
