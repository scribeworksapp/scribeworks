// CRC-32 with polynomial 0x04C11DB7, not reflected, initial value 0 (the Ogg spec).
const table: Uint32Array = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = (n << 24) >>> 0;
        for (let k = 0; k < 8; k++) c = (c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1) >>> 0;
        t[n] = c;
    }
    return t;
})();

/** The CRC of one whole Ogg page, with the page's own CRC field (bytes 22..25) counted as zero. */
export function oggCrc(page: Uint8Array): number {
    let crc = 0;
    for (let i = 0; i < page.length; i++) {
        const byte = i >= 22 && i < 26 ? 0 : page[i];
        crc = (((crc << 8) >>> 0) ^ table[((crc >>> 24) ^ byte) & 0xff]) >>> 0;
    }
    return crc;
}
