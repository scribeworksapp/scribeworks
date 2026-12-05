// Pure reference for the Ogg page and granule rules that modules/audio-decode/ios/OggPageReader.swift follows
// (RFC 3533 pages, RFC 7845 Opus mapping). The Swift reader cannot be built off a Mac, so these tests are the
// automated check of the page logic. Keep the two in step: the same page walk, the same packet joining, the same
// granule maths, the same seek rule.

export const OPUS_RATE = 48_000;
// RFC 7845 section 4.6: start decoding at least 80 ms before the wanted sample so the decoder state has converged.
export const PREROLL_SAMPLES = 3_840;

const PAGE_HEADER_BYTES = 27;
const CONTINUED = 0x01;
const NO_GRANULE = -1;

export interface OggPage {
  offset: number;
  continued: boolean;
  bos: boolean;
  eos: boolean;
  // Granule position of the page: for Opus, the 48 kHz sample count after the last packet that ends on it. -1 when no
  // packet ends on the page.
  granule: number;
  serial: number;
  sequence: number;
  // Payload of each lacing run, concatenated into packets by `readPackets`.
  segments: Uint8Array[];
  // True when the last packet on the page carries on into the next page (last lacing value is 255).
  endsMidPacket: boolean;
}

export interface OpusPacket {
  data: Uint8Array;
  // Index of the page the packet ends on.
  pageIndex: number;
  // Number of 48 kHz samples the packet decodes to.
  samples: number;
  // Granule position after this packet: the 48 kHz sample count of the stream up to and including it.
  endGranule: number;
}

export interface OpusHead {
  channels: number;
  preSkip: number;
  inputRate: number;
  mappingFamily: number;
}

export class OggFormatError extends Error {}

function readGranule(bytes: Uint8Array, at: number): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset + at, 8);
  const low = view.getUint32(0, true);
  const high = view.getUint32(4, true);
  if (low === 0xffffffff && high === 0xffffffff) return NO_GRANULE;
  return high * 2 ** 32 + low;
}

// Walks every page of the file. Throws OggFormatError when the capture pattern is missing where a page should start.
export function readPages(bytes: Uint8Array): OggPage[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const pages: OggPage[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    if (offset + PAGE_HEADER_BYTES > bytes.length)
      throw new OggFormatError('Truncated page header');
    if (
      bytes[offset] !== 0x4f ||
      bytes[offset + 1] !== 0x67 ||
      bytes[offset + 2] !== 0x67 ||
      bytes[offset + 3] !== 0x53
    ) {
      throw new OggFormatError('Missing OggS capture pattern');
    }
    const flags = bytes[offset + 5];
    const segmentCount = bytes[offset + 26];
    const lacingEnd = offset + PAGE_HEADER_BYTES + segmentCount;
    if (lacingEnd > bytes.length) throw new OggFormatError('Truncated segment table');
    const segments: Uint8Array[] = [];
    let cursor = lacingEnd;
    for (let i = 0; i < segmentCount; i += 1) {
      const length = bytes[offset + PAGE_HEADER_BYTES + i];
      if (cursor + length > bytes.length) throw new OggFormatError('Truncated page body');
      segments.push(bytes.subarray(cursor, cursor + length));
      cursor += length;
    }
    pages.push({
      offset,
      continued: (flags & CONTINUED) !== 0,
      bos: (flags & 0x02) !== 0,
      eos: (flags & 0x04) !== 0,
      granule: readGranule(bytes, offset + 6),
      serial: view.getUint32(offset + 14, true),
      sequence: view.getUint32(offset + 18, true),
      segments,
      endsMidPacket: segmentCount > 0 && bytes[lacingEnd - 1] === 255,
    });
    offset = cursor;
  }
  return pages;
}

// Samples per packet at 48 kHz, from the TOC byte (RFC 6716 section 3.1).
export function packetSamples(packet: Uint8Array): number {
  if (packet.length === 0) return 0;
  const toc = packet[0];
  const config = toc >> 3;
  let frameSamples: number;
  if (config < 12) frameSamples = [480, 960, 1920, 2880][config % 4];
  else if (config < 16) frameSamples = [480, 960][config % 2];
  else frameSamples = [120, 240, 480, 960][config % 4];
  const code = toc & 3;
  if (code === 0) return frameSamples;
  if (code === 1 || code === 2) return frameSamples * 2;
  if (packet.length < 2) throw new OggFormatError('Truncated packet');
  return frameSamples * (packet[1] & 0x3f);
}

export function parseOpusHead(packet: Uint8Array): OpusHead {
  const magic = 'OpusHead';
  if (packet.length < 19 || [...magic].some((ch, i) => packet[i] !== ch.charCodeAt(0))) {
    throw new OggFormatError('Not an Ogg Opus stream');
  }
  const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  return {
    channels: packet[9],
    preSkip: view.getUint16(10, true),
    inputRate: view.getUint32(12, true),
    mappingFamily: packet[18],
  };
}

export interface OpusStream {
  head: OpusHead;
  pages: OggPage[];
  // Audio packets only (OpusHead and OpusTags are dropped), in file order.
  packets: OpusPacket[];
}

function concat(parts: Uint8Array[]): Uint8Array {
  if (parts.length === 1) return parts[0];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

// Joins lacing runs into packets (a run shorter than 255 ends a packet; 255 carries on, across pages too), drops the
// two header packets, and gives every audio packet its end granule: the page granule for the last packet that ends on
// a page, and each earlier one on that page the granule minus the samples of the packets after it.
export function readOpusStream(bytes: Uint8Array): OpusStream {
  const pages = readPages(bytes);
  const raw: { data: Uint8Array; pageIndex: number }[] = [];
  let pending: Uint8Array[] = [];
  pages.forEach((page, pageIndex) => {
    for (const segment of page.segments) {
      pending.push(segment);
      if (segment.length < 255) {
        raw.push({ data: concat(pending), pageIndex });
        pending = [];
      }
    }
  });
  if (raw.length < 2) throw new OggFormatError('Not an Ogg Opus stream');
  const head = parseOpusHead(raw[0].data);
  if (head.mappingFamily !== 0 || head.channels < 1 || head.channels > 2) {
    throw new OggFormatError('Unsupported Opus channel mapping');
  }
  const audio = raw.slice(2).filter((packet) => packet.data.length > 0);
  const packets: OpusPacket[] = audio.map((packet) => ({
    data: packet.data,
    pageIndex: packet.pageIndex,
    samples: packetSamples(packet.data),
    endGranule: 0,
  }));
  let end = packets.length;
  while (end > 0) {
    const pageIndex = packets[end - 1].pageIndex;
    let start = end;
    while (start > 0 && packets[start - 1].pageIndex === pageIndex) start -= 1;
    let granule = pages[pageIndex].granule;
    for (let i = end - 1; i >= start; i -= 1) {
      packets[i].endGranule = granule;
      granule -= packets[i].samples;
    }
    end = start;
  }
  return { head, pages, packets };
}

export interface SeekPoint {
  // Index into `packets` to start decoding from.
  packetIndex: number;
  // Granule position of the start of that packet (its output begins at this 48 kHz sample count).
  startGranule: number;
  // 48 kHz samples of output to drop after decoding from packetIndex, so playback starts exactly at fromMs.
  skipSamples: number;
}

// The packet to start decoding from so the output reaches fromMs: the first packet of the page that precedes
// (target - 80 ms preroll), found by granule position. The target counts the pre-skip, which is not audio. Start of the
// file (or a target inside the first 80 ms) starts at packet 0 with a fresh decoder.
export function seek(stream: OpusStream, fromMs: number): SeekPoint {
  const target = Math.round((fromMs * OPUS_RATE) / 1000) + stream.head.preSkip;
  const wanted = target - PREROLL_SAMPLES;
  let packetIndex = 0;
  if (wanted > 0) {
    // Last page whose granule is at or before `wanted`; decoding starts on the page after it.
    let pageIndex = -1;
    for (let i = 0; i < stream.pages.length; i += 1) {
      const granule = stream.pages[i].granule;
      if (granule !== NO_GRANULE && granule <= wanted) pageIndex = i;
      else if (granule > wanted) break;
    }
    if (pageIndex >= 0) {
      const next = stream.packets.findIndex((packet) => packet.pageIndex > pageIndex);
      packetIndex = next < 0 ? Math.max(stream.packets.length - 1, 0) : next;
    }
  }
  const first = stream.packets[packetIndex];
  const startGranule = first ? first.endGranule - first.samples : 0;
  return { packetIndex, startGranule, skipSamples: Math.max(target - startGranule, 0) };
}

// Samples of audio in the stream at 48 kHz: the last granule less the pre-skip.
export function totalSamples(stream: OpusStream): number {
  const last = stream.packets[stream.packets.length - 1];
  return last ? Math.max(last.endGranule - stream.head.preSkip, 0) : 0;
}
