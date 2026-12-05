import { oggCrc } from './oggCrc';

const concat = (a: Uint8Array, b: Uint8Array): Uint8Array => {
    if (a.length === 0) return b;
    const out = new Uint8Array(a.length + b.length);
    out.set(a, 0);
    out.set(b, a.length);
    return out;
};

/**
 * Checks an Ogg stream as it passes through, one chunk at a time: every page starts with OggS, every
 * page's CRC-32 is right, and the last page is marked end-of-stream. ChaCha20 has no authentication
 * tag, so this is what tells a damaged, truncated or wrongly keyed download from a good one. It holds
 * at most one page (under 65 KB) at a time.
 */
export class OggStreamValidator {
    private pending: Uint8Array = new Uint8Array(0);
    private lastHeaderType = 0;
    private pages = 0;

    push(chunk: Uint8Array): void {
        const p = concat(this.pending, chunk);
        let at = 0;
        for (;;) {
            if (p.length - at < 27) break;
            if (p[at] !== 0x4f || p[at + 1] !== 0x67 || p[at + 2] !== 0x67 || p[at + 3] !== 0x53) {
                throw new Error(`Ogg: page ${this.pages} does not start with OggS`);
            }
            const segments = p[at + 26];
            if (p.length - at < 27 + segments) break;
            let body = 0;
            for (let i = 0; i < segments; i++) body += p[at + 27 + i];
            const size = 27 + segments + body;
            if (p.length - at < size) break;
            const page = p.subarray(at, at + size);
            const stored = (page[22] | (page[23] << 8) | (page[24] << 16) | (page[25] << 24)) >>> 0;
            if (oggCrc(page) !== stored) throw new Error(`Ogg: page ${this.pages} fails its CRC`);
            this.lastHeaderType = page[5];
            this.pages++;
            at += size;
        }
        this.pending = p.slice(at);
    }

    finish(): void {
        if (this.pages === 0) throw new Error('Ogg: no pages');
        if (this.pending.length > 0) throw new Error('Ogg: the stream ends inside a page (truncated)');
        if ((this.lastHeaderType & 0x04) === 0) throw new Error('Ogg: the last page is not end-of-stream (truncated)');
    }
}
