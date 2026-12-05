import { concat, readU16, readU32, u16le, u32le } from './bytes';

// Little-endian packets. App to device: [0x01][cmd u16][params]. Device to app, byte 0 is the type:
// 1 = command response [0x01][cmd u16][fields], 2 = recording data.
export const CMD_HANDSHAKE = 1;
export const CMD_GET_SSN = 2;
export const CMD_GET_SESSIONS = 26;
export const CMD_SYNC_START = 28;
export const CMD_SYNC_STOP = 29; // as a request; the reply to it is cmd 30
export const CMD_SYNC_TAIL = 29; // the device's end-of-file reply
export const CMD_SYNC_STOP_RSP = 30;
export const CMD_DELETE = 30;
export const CMD_DELETE_RSP = 31;

export const FE10 = 0xfe10; // app to device: serial signature
export const FE11 = 0xfe11; // device to app: send your public key
export const FE12 = 0xfe12; // session secret or public-key carrier
export const FE30 = 0xfe30; // ECC start: protocol 30

export const PACKET_COMMAND = 1;
export const PACKET_DATA = 2;
export const NO_MORE_DATA = 0xffffffff;
export const FE_CHUNK_SIZE = 100;

export function buildCommand(cmd: number, params: ArrayLike<number> = []): Uint8Array {
  return concat([0x01], u16le(cmd), params);
}

// [01][01 00][02 00][P if protocol >= 3][token padded with '0' to 16, or 32 from protocol 9]
export function buildHandshake(
  token: string,
  protocolVersion: number,
  second: boolean,
): Uint8Array {
  const width = protocolVersion >= 9 ? 32 : 16;
  const text = Array.from(new TextEncoder().encode(token)).slice(0, width);
  while (text.length < width) text.push(0x30);
  const body = [0x02, 0x00];
  if (protocolVersion >= 3) body.push(second ? 1 : 0);
  return buildCommand(CMD_HANDSHAKE, [...body, ...text]);
}

export interface HandshakeReply {
  status: number;
  protocolVersion: number;
}

// [3] status, [4..5] protocol version.
export function parseHandshakeReply(packet: Uint8Array): HandshakeReply {
  if (packet.length < 6) throw new RangeError('handshake reply too short');
  return { status: packet[3], protocolVersion: readU16(packet, 4) };
}

export function buildSessionList(now: number, startSession = 0, flag = 0): Uint8Array {
  return buildCommand(CMD_GET_SESSIONS, [...u32le(now), ...u32le(startSession), flag]);
}

export interface SessionListPage {
  total: number;
  firstIndex: number;
  entries: { sessionId: number; size: number }[];
}

// [7..8] total, [9..10] index of the first entry, entries from 11: session u32, size u32, then
// 0 (protocol 1), 1 (2 to 6) or 2 (7 and up) extra bytes.
export function parseSessionListPage(packet: Uint8Array, protocolVersion: number): SessionListPage {
  if (packet.length < 11) throw new RangeError('session list reply too short');
  const entrySize = protocolVersion === 1 ? 8 : protocolVersion <= 6 ? 9 : 10;
  const entries: SessionListPage['entries'] = [];
  for (let at = 11; at + entrySize <= packet.length; at += entrySize) {
    entries.push({ sessionId: readU32(packet, at), size: readU32(packet, at + 4) });
  }
  return { total: readU16(packet, 7), firstIndex: readU16(packet, 9), entries };
}

export function buildSyncStart(
  sessionId: number,
  startOffset: number,
  endOffset: number,
): Uint8Array {
  return buildCommand(CMD_SYNC_START, [
    ...u32le(sessionId),
    ...u32le(startOffset),
    ...u32le(endOffset),
  ]);
}

export function buildSyncStop(): Uint8Array {
  return buildCommand(CMD_SYNC_STOP);
}

// Never sent except by PlaudSource behind the per-device delete switch.
export function buildDelete(sessionId: number): Uint8Array {
  return buildCommand(CMD_DELETE, u32le(sessionId));
}

export function commandOf(packet: Uint8Array): number | null {
  return packet.length >= 3 && packet[0] === PACKET_COMMAND ? readU16(packet, 1) : null;
}

export type DataPacket =
  { kind: 'data'; sessionId: number | null; offset: number; bytes: Uint8Array } | { kind: 'end' };

// [02][session u32, from protocol 7][offset u32][len u8][bytes]. Offset 0xFFFFFFFF means no more data.
export function parseDataPacket(packet: Uint8Array, protocolVersion: number): DataPacket | null {
  if (packet[0] !== PACKET_DATA) return null;
  let at = 1;
  let sessionId: number | null = null;
  if (protocolVersion >= 7) {
    if (packet.length < 5) return null;
    sessionId = readU32(packet, 1);
    at = 5;
  }
  if (packet.length < at + 5) return null;
  const offset = readU32(packet, at);
  if (offset === NO_MORE_DATA) return { kind: 'end' };
  const length = packet[at + 4];
  return { kind: 'data', sessionId, offset, bytes: packet.subarray(at + 5, at + 5 + length) };
}

export function buildDataPacket(sessionId: number, offset: number, bytes: Uint8Array): Uint8Array {
  return concat([PACKET_DATA], u32le(sessionId), u32le(offset), [bytes.length], bytes);
}

// [cmd u16][total u8][index u8][<= 100 bytes], raw (no 0x01 prefix); used for FE10 and FE12.
export function buildFeChunks(cmd: number, blob: Uint8Array): Uint8Array[] {
  const total = Math.max(1, Math.ceil(blob.length / FE_CHUNK_SIZE));
  return Array.from({ length: total }, (_, index) =>
    concat(
      u16le(cmd),
      [total, index],
      blob.subarray(index * FE_CHUNK_SIZE, (index + 1) * FE_CHUNK_SIZE),
    ),
  );
}

export interface FeChunk {
  cmd: number;
  total: number;
  index: number;
  data: Uint8Array;
}

export function parseFeChunk(packet: Uint8Array): FeChunk | null {
  if (packet.length < 4) return null;
  const cmd = readU16(packet, 0);
  if (cmd < 0xfe00) return null;
  return { cmd, total: packet[2], index: packet[3], data: packet.subarray(4) };
}

export type BlePlatform = 'ios' | 'android';

const MODEL_PREFIXES = ['881', '888', '880', '882', '860'];
const COMPANY_ID = [0x5d, 0x00];

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

function hasModelPrefix(serial: string): boolean {
  return MODEL_PREFIXES.some((m) => serial.startsWith(m));
}

// Manufacturer data is [company u16 0x005D][n][project, n bytes][L][version, L bytes][S][serial, S bytes].
// iOS hands us the company id; Android strips it. The serial's uppercase hex starts with the
// 3-digit model code. If the data has not that shape, scan for an 8-byte window that does.
export function serialFromManufacturerData(
  bytes: Uint8Array,
  platform: BlePlatform,
): string | null {
  const body =
    platform === 'ios' &&
    bytes.length >= 2 &&
    bytes[0] === COMPANY_ID[0] &&
    bytes[1] === COMPANY_ID[1]
      ? bytes.subarray(2)
      : bytes;
  if (body.length > 2) {
    const versionAt = 1 + body[0];
    const serialAt = versionAt + 1 + (body[versionAt] ?? 0);
    const length = body[serialAt];
    if (
      versionAt < body.length &&
      length >= 8 &&
      length <= 10 &&
      serialAt + 1 + length <= body.length
    ) {
      const serial = hex(body.subarray(serialAt + 1, serialAt + 1 + length));
      if (hasModelPrefix(serial)) return serial;
    }
  }
  for (let at = 0; at + 8 <= body.length; at++) {
    const window = hex(body.subarray(at, at + 8));
    if (hasModelPrefix(window)) return window;
  }
  return null;
}
