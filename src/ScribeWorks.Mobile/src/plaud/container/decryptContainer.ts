import { chacha20 } from '@noble/ciphers/chacha.js';
import forge from 'node-forge';
import type { PlaudKeys } from '../../core/plaud/PlaudKeys';
import { OggStreamValidator } from './OggStreamValidator';

const MAGIC = 'PLAUD.AI';
const HEADER_MIN = 512;
const BLOCK = 64; // ChaCha20 block size; every piece but the last must be a multiple of it
/** Largest plaintext chunk the generator yields. */
export const CONTAINER_CHUNK_BYTES = 64 * 1024;

export type ContainerSource = Uint8Array | AsyncIterable<Uint8Array> | Iterable<Uint8Array>;

const u16 = (d: Uint8Array, o: number) => d[o] | (d[o + 1] << 8);
const u32 = (d: Uint8Array, o: number) => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;

const join = (a: Uint8Array, b: Uint8Array): Uint8Array => {
    if (a.length === 0) return b;
    const out = new Uint8Array(a.length + b.length);
    out.set(a, 0);
    out.set(b, a.length);
    return out;
};

function decryptContentKey(keyCipher: Uint8Array, pem: string): Uint8Array {
    let key: forge.pki.rsa.PrivateKey;
    try {
        key = forge.pki.privateKeyFromPem(pem) as forge.pki.rsa.PrivateKey;
    } catch {
        throw new Error('container: the account private key is not a valid PEM');
    }
    let plain: string;
    try {
        plain = key.decrypt(forge.util.binary.raw.encode(keyCipher), 'RSAES-PKCS1-V1_5');
    } catch {
        throw new Error('container: the account key cannot decrypt this recording (wrong key)');
    }
    let content = forge.util.binary.raw.decode(plain);
    if (content.length > 32) content = content.subarray(content.length - 32); // firmware anomaly: use the last 32 bytes
    if (content.length !== 32) throw new Error('container: the content key has the wrong length (wrong key)');
    return content;
}

/**
 * Decrypts a `PLAUD.AI` container (version 1: RSA-wrapped key, plain ChaCha20 body) to Ogg Opus, as
 * roopen219/plaude-archiver documents it. The input is any chunking of the file; the output is Ogg
 * in chunks of at most CONTAINER_CHUNK_BYTES. Memory stays at a few chunks plus one Ogg page.
 *
 * The cipher has no authentication tag, so the Ogg pages are checked as they pass (OggS, per-page
 * CRC, end-of-stream on the last page). The generator throws once it finds a fault, and a throw at
 * the very end means a truncated file: the caller discards what it already received.
 */
export async function* decryptContainer(source: ContainerSource, keys: Pick<PlaudKeys, 'accountPrivateKeyPem'>): AsyncGenerator<Uint8Array> {
    const input: AsyncIterable<Uint8Array> | Iterable<Uint8Array> = source instanceof Uint8Array ? [source] : source;
    let head: Uint8Array = new Uint8Array(0);
    let contentKey: Uint8Array | null = null;
    let nonce = new Uint8Array(0);
    let counter = 0; // in ChaCha blocks
    let carry: Uint8Array = new Uint8Array(0);
    const ogg = new OggStreamValidator();

    function decryptPiece(piece: Uint8Array): Uint8Array {
        const plain = chacha20(contentKey!, nonce, piece, undefined, counter);
        counter += Math.ceil(piece.length / BLOCK);
        ogg.push(plain);
        return plain;
    }

    function* body(data: Uint8Array, last: boolean): Generator<Uint8Array> {
        const buf = join(carry, data);
        carry = new Uint8Array(0);
        let at = 0;
        while (buf.length - at >= CONTAINER_CHUNK_BYTES) {
            yield decryptPiece(buf.subarray(at, at + CONTAINER_CHUNK_BYTES));
            at += CONTAINER_CHUNK_BYTES;
        }
        const rest = buf.subarray(at);
        if (last) {
            if (rest.length > 0) yield decryptPiece(rest);
            return;
        }
        const whole = rest.length - (rest.length % BLOCK);
        if (whole > 0) yield decryptPiece(rest.subarray(0, whole));
        carry = rest.slice(whole);
    }

    for await (const chunk of input) {
        if (contentKey !== null) {
            yield* body(chunk, false);
            continue;
        }
        head = join(head, chunk);
        if (head.length >= 8 && String.fromCharCode(...head.subarray(0, 8)) !== MAGIC) {
            throw new Error('container: not a PLAUD.AI file');
        }
        if (head.length < HEADER_MIN) continue;
        const version = u16(head, 8);
        if (version !== 1) throw new Error(`container: header version ${version} is not supported (version 2 is ECDH)`);
        const headerSize = u16(head, 10);
        if (headerSize < HEADER_MIN) throw new Error(`container: bad header size ${headerSize}`);
        if (head.length < headerSize) continue;
        const segmentSize = u32(head, 144);
        if (segmentSize !== 0) {
            throw new Error(`container: segment size ${segmentSize} (original Note layout) is not supported`);
        }
        counter = u32(head, 128);
        nonce = head.slice(132, 144);
        contentKey = decryptContentKey(head.slice(256, 512), keys.accountPrivateKeyPem);
        const first = head.subarray(headerSize);
        head = new Uint8Array(0);
        yield* body(first, false);
    }
    if (contentKey === null) throw new Error('container: the file ends inside the header (truncated)');
    yield* body(new Uint8Array(0), true);
    ogg.finish();
}

/** Collects the whole decrypted file. For tests and small files; long recordings consume the generator. */
export async function decryptContainerToBytes(source: ContainerSource, keys: Pick<PlaudKeys, 'accountPrivateKeyPem'>): Promise<Uint8Array> {
    const parts: Uint8Array[] = [];
    let total = 0;
    for await (const part of decryptContainer(source, keys)) {
        parts.push(part);
        total += part.length;
    }
    const out = new Uint8Array(total);
    let at = 0;
    for (const part of parts) {
        out.set(part, at);
        at += part.length;
    }
    return out;
}
