import { describe, expect, it } from 'vitest';
import {
  OggFormatError,
  OPUS_RATE,
  PREROLL_SAMPLES,
  readOpusStream,
  readPages,
  seek,
  totalSamples,
} from './oggPages';

const PRE_SKIP = 312;
const FRAME = 960; // 20 ms at 48 kHz
const FIXTURE_FRAMES = 200; // 4 s

function opusHead(channels: number, mappingFamily = 0): Uint8Array {
  const bytes = new Uint8Array(19);
  bytes.set([...'OpusHead'].map((ch) => ch.charCodeAt(0)));
  const view = new DataView(bytes.buffer);
  bytes[8] = 1;
  bytes[9] = channels;
  view.setUint16(10, PRE_SKIP, true);
  view.setUint32(12, 44_100, true);
  bytes[18] = mappingFamily;
  return bytes;
}

// A 20 ms CELT-only packet (TOC config 19 is 20 ms; code 0 is one frame) of `length` bytes.
function audioPacket(length: number, seed: number): Uint8Array {
  const bytes = new Uint8Array(length);
  bytes.fill(seed & 0xff);
  bytes[0] = 19 << 3;
  return bytes;
}

function lacing(packet: Uint8Array, open: boolean): number[] {
  const values: number[] = [];
  let left = packet.length;
  while (left >= 255) {
    values.push(255);
    left -= 255;
  }
  if (!open) values.push(left);
  return values;
}

function page(
  sequence: number,
  granule: number,
  parts: { bytes: Uint8Array; open: boolean }[],
  flags: number,
): Uint8Array {
  const table = parts.flatMap((part) => lacing(part.bytes, part.open));
  const bodyLength = parts.reduce((sum, part) => sum + part.bytes.length, 0);
  const out = new Uint8Array(27 + table.length + bodyLength);
  const view = new DataView(out.buffer);
  out.set([0x4f, 0x67, 0x67, 0x53]);
  out[5] = flags;
  if (granule < 0) view.setUint32(6, 0xffffffff, true);
  else view.setUint32(6, granule % 2 ** 32, true);
  view.setUint32(10, granule < 0 ? 0xffffffff : Math.floor(granule / 2 ** 32), true);
  view.setUint32(14, 0x1234, true);
  view.setUint32(18, sequence, true);
  out[26] = table.length;
  out.set(table, 27);
  let at = 27 + table.length;
  for (const part of parts) {
    out.set(part.bytes, at);
    at += part.bytes.length;
  }
  return out;
}

function join(chunks: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

// Header pages, then pages of 25 packets (0.5 s) each. Granules count from the first packet, pre-skip included.
function buildFixture(
  channels = 1,
  mappingFamily = 0,
): { bytes: Uint8Array; packets: Uint8Array[] } {
  const packets = Array.from({ length: FIXTURE_FRAMES }, (_, i) => audioPacket(40 + (i % 7), i));
  const tags = new Uint8Array([...'OpusTags'].map((ch) => ch.charCodeAt(0)));
  const chunks = [
    page(0, 0, [{ bytes: opusHead(channels, mappingFamily), open: false }], 0x02),
    page(1, 0, [{ bytes: tags, open: false }], 0),
  ];
  let sequence = 2;
  for (let start = 0; start < packets.length; start += 25) {
    const group = packets.slice(start, start + 25);
    const last = start + 25 >= packets.length;
    const parts = group.map((bytes) => ({ bytes, open: false }));
    const granule = (start + group.length) * FRAME;
    chunks.push(page(sequence, granule, parts, last ? 0x04 : 0));
    sequence += 1;
  }
  return { bytes: join(chunks), packets };
}

// Same stream, but packet 74 is long and split over two pages, to exercise joining across pages.
function buildSplitFixture(): { bytes: Uint8Array; packets: Uint8Array[] } {
  const packets = Array.from({ length: 100 }, (_, i) => audioPacket(i === 74 ? 600 : 40, i));
  const tags = new Uint8Array([...'OpusTags'].map((ch) => ch.charCodeAt(0)));
  const chunks = [
    page(0, 0, [{ bytes: opusHead(1), open: false }], 0x02),
    page(1, 0, [{ bytes: tags, open: false }], 0),
  ];
  // Page A: packets 0-73 plus the first 510 bytes of packet 74 (two full 255 runs, open). No packet ends after 73.
  const long = packets[74];
  const partA = long.subarray(0, 510);
  const partB = long.subarray(510);
  chunks.push(
    page(
      2,
      74 * FRAME,
      [
        ...packets.slice(0, 74).map((bytes) => ({ bytes, open: false })),
        { bytes: partA, open: true },
      ],
      0,
    ),
  );
  chunks.push(
    page(
      3,
      100 * FRAME,
      [
        { bytes: partB, open: false },
        ...packets.slice(75).map((bytes) => ({ bytes, open: false })),
      ],
      0x01 | 0x04,
    ),
  );
  return { bytes: join(chunks), packets };
}

describe('oggPages', () => {
  it('packets and granule positions from fixture', () => {
    const { bytes, packets } = buildFixture();
    const stream = readOpusStream(bytes);

    expect(stream.head).toEqual({
      channels: 1,
      preSkip: PRE_SKIP,
      inputRate: 44_100,
      mappingFamily: 0,
    });
    expect(stream.pages).toHaveLength(2 + FIXTURE_FRAMES / 25);
    expect(stream.pages[0].bos).toBe(true);
    expect(stream.pages.at(-1)?.eos).toBe(true);
    expect(stream.packets).toHaveLength(FIXTURE_FRAMES);
    expect(stream.packets.map((p) => p.data)).toEqual(packets);
    expect(stream.packets.every((p) => p.samples === FRAME)).toBe(true);
    expect(stream.packets[0].endGranule).toBe(FRAME);
    expect(stream.packets[24].endGranule).toBe(25 * FRAME);
    expect(stream.packets[25].endGranule).toBe(26 * FRAME);
    expect(stream.packets.at(-1)?.endGranule).toBe(FIXTURE_FRAMES * FRAME);
    expect(totalSamples(stream)).toBe(FIXTURE_FRAMES * FRAME - PRE_SKIP);
  });

  it('packets and granule positions from fixture: a packet continued over a page boundary is joined', () => {
    const { bytes, packets } = buildSplitFixture();
    const stream = readOpusStream(bytes);

    expect(stream.packets.map((p) => p.data)).toEqual(packets);
    expect(stream.packets[74].pageIndex).toBe(3);
    expect(stream.packets[73].pageIndex).toBe(2);
    expect(stream.packets[74].endGranule).toBe(75 * FRAME);
    expect(stream.pages[2].endsMidPacket).toBe(true);
    expect(stream.pages[3].continued).toBe(true);
  });

  it('packets and granule positions from fixture: a page with no granule is read as -1', () => {
    const { bytes } = buildSplitFixture();
    expect(readPages(bytes).every((p) => p.granule >= 0)).toBe(true);
    const noGranule = page(9, -1, [{ bytes: audioPacket(10, 1), open: false }], 0);
    expect(readPages(noGranule)[0].granule).toBe(-1);
  });

  it('packets and granule positions from fixture: refuses what is not Ogg Opus', () => {
    expect(() => readPages(new Uint8Array([1, 2, 3, 4]))).toThrow(OggFormatError);
    const surround = buildFixture(6, 1).bytes;
    expect(() => readOpusStream(surround)).toThrow(OggFormatError);
  });

  it('seek finds the page before fromMs', () => {
    const { bytes } = buildFixture();
    const stream = readOpusStream(bytes);

    // The start of the file decodes from packet 0 and drops only the pre-skip.
    expect(seek(stream, 0)).toEqual({ packetIndex: 0, startGranule: 0, skipSamples: PRE_SKIP });
    // Inside the first 80 ms there is no earlier page: still packet 0.
    expect(seek(stream, 50).packetIndex).toBe(0);

    // 2.0 s: target = 96000 + pre-skip = 96312; wanted = 92472. Pages end every 24000 samples, so the last page
    // ending at or before `wanted` ends at 72000 (packet 74), and decoding starts at packet 75.
    const point = seek(stream, 2000);
    const target = 2 * OPUS_RATE + PRE_SKIP;
    const wanted = target - PREROLL_SAMPLES;
    const pageBefore = stream.pages.findLastIndex((p) => p.granule <= wanted);
    expect(stream.pages[pageBefore].granule).toBe(72_000);
    expect(stream.pages[pageBefore + 1].granule).toBeGreaterThan(wanted);
    expect(stream.packets[point.packetIndex].pageIndex).toBe(pageBefore + 1);
    expect(point.packetIndex).toBe(75);
    expect(point.startGranule).toBe(75 * FRAME);
    // The decoder has at least the 80 ms preroll before the wanted sample, and never more than a page and a bit.
    expect(target - point.startGranule).toBeGreaterThanOrEqual(PREROLL_SAMPLES);
    expect(point.skipSamples).toBe(target - point.startGranule);
  });

  it('seek finds the page before fromMs: the end of the file lands on the last page', () => {
    const stream = readOpusStream(buildFixture().bytes);
    const point = seek(stream, 1_000_000);
    expect(point.packetIndex).toBe(stream.packets.length - 1);
  });
});
