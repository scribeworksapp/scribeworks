import { describe, expect, it } from 'vitest';
import forge from 'node-forge';
import { CONTAINER_CHUNK_BYTES, decryptContainer, decryptContainerToBytes } from './decryptContainer';
import { makeContainer, makeOggOpus, makeTestKeys } from './testing/makeContainer';

const keys = makeTestKeys();

function chunked(data: Uint8Array, size: number): Uint8Array[] {
    const out: Uint8Array[] = [];
    for (let i = 0; i < data.length; i += size) out.push(data.subarray(i, i + size));
    return out;
}

describe('container', () => {
    it('container: decrypts to Ogg Opus', async () => {
        const ogg = makeOggOpus(120);
        const plain = await decryptContainerToBytes(makeContainer(ogg, keys, { counter: 7 }), keys);
        expect(plain).toEqual(ogg);
        expect(String.fromCharCode(...plain.subarray(0, 4))).toBe('OggS');
    });

    it('container: wrong key fails', async () => {
        const other = forge.pki.rsa.generateKeyPair({ bits: 2048 });
        const wrong = { ...keys, accountPrivateKeyPem: forge.pki.privateKeyInfoToPem(forge.pki.wrapRsaPrivateKey(forge.pki.privateKeyToAsn1(other.privateKey))) };
        await expect(decryptContainerToBytes(makeContainer(makeOggOpus(10), keys), wrong)).rejects.toThrow(/wrong key/);
    });

    it('container: truncated file fails', async () => {
        const file = makeContainer(makeOggOpus(120), keys);
        await expect(decryptContainerToBytes(file.subarray(0, 300), keys)).rejects.toThrow(/header/);
        await expect(decryptContainerToBytes(file.subarray(0, file.length - 1), keys)).rejects.toThrow(/truncated|CRC/);
        await expect(decryptContainerToBytes(file.subarray(0, 512 + 400), keys)).rejects.toThrow(/truncated|CRC/);
        const damaged = file.slice();
        damaged[600] ^= 0xff;
        await expect(decryptContainerToBytes(damaged, keys)).rejects.toThrow(/CRC|OggS/);
    });

    it('container: streams in chunks', async () => {
        const ogg = makeOggOpus(4000); // about 330 KB of Ogg
        const file = makeContainer(ogg, keys);
        const sizes: number[] = [];
        const parts: Uint8Array[] = [];
        // Odd input chunk sizes, and the first one splits the header.
        for await (const part of decryptContainer(chunked(file, 1000), keys)) {
            sizes.push(part.length);
            parts.push(part);
        }
        expect(sizes.length).toBeGreaterThan(4);
        expect(Math.max(...sizes)).toBeLessThanOrEqual(CONTAINER_CHUNK_BYTES);
        expect(Buffer.concat(parts)).toEqual(Buffer.from(ogg));
    });
});
