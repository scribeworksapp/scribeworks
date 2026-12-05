import { randomBytes } from '@noble/ciphers/utils.js';
import { chacha20poly1305 } from '@noble/ciphers/chacha.js';
import forge from 'node-forge';
import type { BleLink } from '../../core/plaud/BleLink';
import type { PlaudKeys } from '../../core/plaud/PlaudKeys';
import {
  concat,
  fromBinaryString,
  readU16,
  readU32,
  toBinaryString,
  u16le,
  u32le,
} from '../protocol/bytes';
import {
  CMD_DELETE,
  CMD_GET_SESSIONS,
  CMD_HANDSHAKE,
  CMD_SYNC_START,
  CMD_SYNC_STOP,
  FE10,
  FE11,
  FE12,
  FE30,
  buildDataPacket,
  buildFeChunks,
  parseFeChunk,
} from '../protocol/codec';
import { PlaudCipher, SESSION_CHECK } from '../protocol/PlaudCipher';

export interface FakeRecording {
  id: number;
  // Opaque here: the audio file's bytes.
  bytes: Uint8Array;
}

export interface FakePlaudDeviceOptions {
  protocolVersion?: number;
  bindToken?: string;
  recordings?: FakeRecording[];
  // The write limit right after connecting (20 bytes), and what it becomes after raiseWriteLimitAfterMs (default 20 ms).
  initialMaxWrite?: number;
  finalMaxWrite?: number;
  raiseWriteLimitAfterMs?: number;
  // Flips a bit in the Nth (0-based) encrypted data packet the device sends.
  corruptDataPacket?: number;
  // The device answers the unlock with 0xFE11 first (an unbound device), then expects the public key.
  askForPublicKey?: boolean;
  dataChunkSize?: number;
  tailCrc?: number;
}

export interface FakePlaudDevice {
  link: BleLink;
  keys: PlaudKeys;
  recordings: FakeRecording[];
  // Command numbers the device has received after the unlock, in order.
  commands: number[];
  // Writes the device dropped for being longer than the write limit.
  droppedWrites: number;
  // Offsets the device was asked to stream from, per sync start.
  syncStarts: { id: number; start: number; end: number }[];
}

let cachedRsa: forge.pki.rsa.KeyPair | null = null;

// Generated once per process: RSA-2048 generation in pure JS takes seconds.
export function generateAccountKey(): forge.pki.rsa.KeyPair {
  cachedRsa ??= forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
  return cachedRsa;
}

export function sampleRecordings(): FakeRecording[] {
  const make = (id: number, size: number) => ({
    id,
    bytes: Uint8Array.from({ length: size }, (_, i) => (i * 7 + id) & 0xff),
  });
  return [make(1_765_000_000, 1000), make(1_765_100_000, 450)];
}

export function createFakePlaudDevice(options: FakePlaudDeviceOptions = {}): FakePlaudDevice {
  const protocolVersion = options.protocolVersion ?? 20;
  const bindToken = options.bindToken ?? 'user-0123';
  const chunkSize = options.dataChunkSize ?? 100;
  const account = generateAccountKey();
  const serial = '8810000000000001';
  const signature = randomBytes(256);
  const secret = { key: randomBytes(32), nonce: randomBytes(12), aad: randomBytes(12) };
  const deviceCipher = new PlaudCipher(secret, 1);
  const appCipher = new PlaudCipher(secret, 2);
  const keys: PlaudKeys = {
    serial,
    snSignature: btoa(String.fromCharCode(...signature)),
    accountPrivateKeyPem: forge.pki.privateKeyToPem(account.privateKey),
    bindToken: bindToken.padEnd(32, '0'),
  };

  const listeners = new Set<(bytes: Uint8Array) => void>();
  const state = {
    unlocked: false,
    sigParts: new Map<number, Uint8Array>(),
    keyParts: new Map<number, Uint8Array>(),
    dataSent: 0,
  };
  let publicKey = account.publicKey;

  const device: FakePlaudDevice = {
    link: undefined as unknown as BleLink,
    keys,
    recordings: options.recordings ?? sampleRecordings(),
    commands: [],
    droppedWrites: 0,
    syncStarts: [],
  };

  const emit = (bytes: Uint8Array) => listeners.forEach((l) => l(bytes));
  const sendPlain = (bytes: Uint8Array) => emit(bytes);
  const sendEncrypted = (bytes: Uint8Array, corrupt = false) => {
    const wire = deviceCipher.seal(bytes);
    if (corrupt) wire[0] ^= 0x01;
    emit(wire);
  };
  const reply = (cmd: number, fields: ArrayLike<number> = []) =>
    sendEncrypted(concat([1], u16le(cmd), fields));

  const sendSecret = () => {
    const check = chacha20poly1305(secret.key, secret.nonce, secret.aad).encrypt(
      new TextEncoder().encode(SESSION_CHECK),
    );
    const plain = concat(secret.key, secret.nonce, secret.aad, check);
    const wrapped = fromBinaryString(publicKey.encrypt(toBinaryString(plain), 'RSAES-PKCS1-V1_5'));
    buildFeChunks(FE12, wrapped).forEach(sendPlain);
    // From here the app's packets are encrypted: one whose first bytes happen to read as an unlock chunk must not be
    // taken for one.
    state.unlocked = true;
  };

  const onUnlockPacket = (packet: Uint8Array) => {
    if (protocolVersion >= 30) {
      sendPlain(concat(u16le(FE30), [2], randomBytes(16 + 64 + 65)));
      return;
    }
    const chunk = parseFeChunk(packet);
    if (!chunk) return;
    if (chunk.cmd === FE10) {
      state.sigParts.set(chunk.index, chunk.data);
      if (state.sigParts.size < chunk.total) return;
      const got = concat(
        ...[...state.sigParts.keys()].sort((a, b) => a - b).map((k) => state.sigParts.get(k)!),
      );
      state.sigParts.clear();
      // A device that rejects the signature just goes quiet.
      if (got.length !== signature.length || !got.every((b, i) => b === signature[i])) return;
      if (options.askForPublicKey) sendPlain(concat(u16le(FE11), [1, 0]));
      else sendSecret();
    } else if (chunk.cmd === FE12) {
      state.keyParts.set(chunk.index, chunk.data);
      if (state.keyParts.size < chunk.total) return;
      const pem = new TextDecoder().decode(
        concat(
          ...[...state.keyParts.keys()].sort((a, b) => a - b).map((k) => state.keyParts.get(k)!),
        ),
      );
      state.keyParts.clear();
      publicKey = forge.pki.publicKeyFromPem(pem) as forge.pki.rsa.PublicKey;
      sendSecret();
    }
  };

  const streamFile = (id: number, start: number, end: number) => {
    const file = device.recordings.find((r) => r.id === id);
    reply(CMD_SYNC_START, concat(u32le(id), [file ? 0 : 1]));
    if (!file) return;
    for (let at = start; at < Math.min(end, file.bytes.length); at += chunkSize) {
      const piece = file.bytes.subarray(at, Math.min(at + chunkSize, end, file.bytes.length));
      sendEncrypted(buildDataPacket(id, at, piece), state.dataSent === options.corruptDataPacket);
      state.dataSent += 1;
    }
    reply(29, concat(u32le(id), u16le(options.tailCrc ?? 0xffff)));
  };

  const onCommand = (packet: Uint8Array) => {
    const cmd = readU16(packet, 1);
    device.commands.push(cmd);
    if (cmd === CMD_HANDSHAKE) {
      const token = new TextDecoder().decode(packet.subarray(6, 6 + 32));
      const ok = token === bindToken.padEnd(32, '0');
      reply(CMD_HANDSHAKE, [
        ok ? 0 : 1,
        ...u16le(protocolVersion),
        5,
        30,
        1,
        1,
        0,
        1,
        0x56,
        0,
        7,
        1,
      ]);
    } else if (cmd === CMD_GET_SESSIONS) {
      const now = packet.subarray(3, 7);
      const entry = (r: FakeRecording) => concat(u32le(r.id), u32le(r.bytes.length), [0, 0]);
      const all = device.recordings;
      if (all.length === 0) reply(CMD_GET_SESSIONS, concat(now, u16le(0), u16le(0)));
      for (let i = 0; i < all.length; i += 2) {
        reply(
          CMD_GET_SESSIONS,
          concat(now, u16le(all.length), u16le(i), ...all.slice(i, i + 2).map(entry)),
        );
      }
    } else if (cmd === CMD_SYNC_START) {
      const request = {
        id: readU32(packet, 3),
        start: readU32(packet, 7),
        end: readU32(packet, 11),
      };
      device.syncStarts.push(request);
      streamFile(request.id, request.start, request.end);
    } else if (cmd === CMD_SYNC_STOP) {
      reply(30);
    } else if (cmd === CMD_DELETE) {
      const id = readU32(packet, 3);
      const at = device.recordings.findIndex((r) => r.id === id);
      if (at >= 0) device.recordings.splice(at, 1);
      reply(31, [at >= 0 ? 0 : 1]);
    }
  };

  // The MTU exchange finishes shortly after connecting, as on a real link.
  const raiseTimer = setTimeout(() => {
    link.maxWrite = options.finalMaxWrite ?? 247;
  }, options.raiseWriteLimitAfterMs ?? 20);
  const link: BleLink = {
    maxWrite: options.initialMaxWrite ?? 20,
    async write(bytes) {
      if (bytes.length > link.maxWrite) {
        device.droppedWrites += 1;
        return;
      }
      const copy = bytes.slice();
      if (!state.unlocked) {
        // Until the session key goes out, packets are plain. After it the app sends encrypted ones.
        if (device.commands.length === 0 && readU16(copy, 0) >= 0xfe00) return onUnlockPacket(copy);
      }
      try {
        const inner = appCipher.open(copy);
        if (inner && inner[0] === 1) {
          state.unlocked = true;
          onCommand(inner);
        }
      } catch {
        // An unauthenticated packet is ignored by the device.
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async close() {
      clearTimeout(raiseTimer);
      listeners.clear();
    },
  };
  device.link = link;
  return device;
}
