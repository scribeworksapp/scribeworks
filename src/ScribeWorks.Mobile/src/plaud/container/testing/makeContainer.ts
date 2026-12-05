import { chacha20 } from '@noble/ciphers/chacha.js';
import forge from 'node-forge';
import type { PlaudKeys } from '../../../core/plaud/PlaudKeys';
import { oggCrc } from '../oggCrc';

const le32 = (v: number) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];

function oggPage(
  serial: number,
  seq: number,
  granule: number,
  packets: Uint8Array[],
  type: number,
): Uint8Array {
  const lacing: number[] = [];
  for (const p of packets) {
    for (let i = 0; i < Math.floor(p.length / 255); i++) lacing.push(255);
    lacing.push(p.length % 255);
  }
  const header = [
    0x4f,
    0x67,
    0x67,
    0x53,
    0,
    type,
    ...le32(granule),
    0,
    0,
    0,
    0,
    ...le32(serial),
    ...le32(seq),
    0,
    0,
    0,
    0,
    lacing.length,
    ...lacing,
  ];
  const size = header.length + packets.reduce((n, p) => n + p.length, 0);
  const page = new Uint8Array(size);
  page.set(header, 0);
  let at = header.length;
  for (const p of packets) {
    page.set(p, at);
    at += p.length;
  }
  page.set(le32(oggCrc(page)), 22);
  return page;
}

/**
 * A valid Ogg Opus stream: OpusHead, OpusTags, then `frames` packets of 80 bytes (16 kHz, 20 ms, mono),
 * 50 packets a page, the last page marked end-of-stream. The frame bytes are deterministic filler, not
 * decodable audio; they are enough for a container test, which checks bytes and page CRCs.
 */
export function makeOggOpus(frames = 120): Uint8Array {
  const text = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
  const head = new Uint8Array([
    ...text('OpusHead'),
    1,
    1,
    312 & 0xff,
    312 >> 8,
    ...le32(16000),
    0,
    0,
    0,
  ]);
  const tags = new Uint8Array([...text('OpusTags'), ...le32(6), ...text('plaude'), ...le32(0)]);
  const pages: Uint8Array[] = [oggPage(1, 0, 0, [head], 0x02), oggPage(1, 1, 0, [tags], 0)];
  let seq = 2;
  for (let i = 0; i < frames; i += 50) {
    const n = Math.min(50, frames - i);
    const packets = Array.from({ length: n }, (_, k) =>
      Uint8Array.from({ length: 80 }, (_, b) => (b === 0 ? 0xb8 : (i + k + b * 7) & 0xff)),
    );
    pages.push(oggPage(1, seq++, 960 * (i + n), packets, i + n >= frames ? 0x04 : 0));
  }
  const out = new Uint8Array(pages.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of pages) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

let cached: PlaudKeys | undefined;

/** A generated RSA-2048 key pair as PlaudKeys (PKCS#8 PEM, as Plaud's gen_key returns). Cached; the first call takes about a second. */
export function makeTestKeys(): PlaudKeys {
  if (cached) return cached;
  const pair = forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
  const pem = forge.pki.privateKeyInfoToPem(
    forge.pki.wrapRsaPrivateKey(forge.pki.privateKeyToAsn1(pair.privateKey)),
  );
  cached = {
    serial: '888888888888',
    snSignature: 'c2lnbmF0dXJl',
    accountPrivateKeyPem: pem,
    bindToken: 'test-user'.padEnd(32, '0'),
  };
  return cached;
}

/** Builds a version 1 `PLAUD.AI` container around `ogg`: a random content key RSA-wrapped to `keys`, the body ChaCha20-encrypted. */
export function makeContainer(
  ogg: Uint8Array,
  keys: PlaudKeys,
  options: { counter?: number; nonce?: Uint8Array; contentKey?: Uint8Array } = {},
): Uint8Array {
  const counter = options.counter ?? 0;
  const nonce = options.nonce ?? Uint8Array.from({ length: 12 }, (_, i) => i + 1);
  const contentKey =
    options.contentKey ?? Uint8Array.from({ length: 32 }, (_, i) => (i * 5 + 3) & 0xff);
  const privateKey = forge.pki.privateKeyFromPem(
    keys.accountPrivateKeyPem,
  ) as forge.pki.rsa.PrivateKey;
  const publicKey = forge.pki.setRsaPublicKey(privateKey.n, privateKey.e);
  const keyCipher = forge.util.binary.raw.decode(
    publicKey.encrypt(forge.util.binary.raw.encode(contentKey), 'RSAES-PKCS1-V1_5'),
  );
  const header = new Uint8Array(512);
  header.set(
    Array.from('PLAUD.AI', (c) => c.charCodeAt(0)),
    0,
  );
  header[8] = 1; // version
  header[10] = 0;
  header[11] = 2; // header size 512
  header.set(le32(counter), 128);
  header.set(nonce, 132);
  header.set(le32(0), 144); // segment size
  header.set(keyCipher, 256);
  const body = chacha20(contentKey, nonce, ogg, undefined, counter);
  const out = new Uint8Array(512 + body.length);
  out.set(header, 0);
  out.set(body, 512);
  return out;
}
