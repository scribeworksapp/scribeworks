import forge from 'node-forge';
import type { BleLink } from '../core/plaud/BleLink';
import type { PlaudKeys } from '../core/plaud/PlaudKeys';
import { concat, fromBinaryString, toBinaryString } from './protocol/bytes';
import {
  CMD_DELETE_RSP,
  CMD_GET_SESSIONS,
  CMD_GET_SSN,
  CMD_HANDSHAKE,
  CMD_SYNC_START,
  CMD_SYNC_STOP_RSP,
  CMD_SYNC_TAIL,
  FE10,
  FE11,
  FE12,
  FE30,
  PACKET_DATA,
  buildDelete,
  buildFeChunks,
  buildHandshake,
  buildSessionList,
  buildSyncStart,
  buildSyncStop,
  commandOf,
  parseDataPacket,
  parseFeChunk,
  parseHandshakeReply,
  parseSessionListPage,
} from './protocol/codec';
import { readU16 } from './protocol/bytes';
import {
  PlaudAuthTagError,
  PlaudCancelledError,
  PlaudHandshakeError,
  PlaudProtocolError,
  PlaudRefusedError,
  PlaudTimeoutError,
  PlaudUnlockError,
  UnsupportedProtocolError,
} from './protocol/errors';
import { PacketInbox } from './protocol/PacketInbox';
import { PlaudCipher, parseSessionSecret } from './protocol/PlaudCipher';

export interface PlaudRecording {
  // The session id: the recording's start time in Unix seconds.
  id: number;
  size: number;
}

export interface PlaudDownloadResult {
  bytes: number;
  // The CRC from the device's tail packet, when it sent one.
  tailCrc: number | null;
}

export interface PlaudSessionOptions {
  // Overrides keys.bindToken, the token the device was paired with.
  bindToken?: string;
  // Reads the Unix time for the session list request.
  now?: () => number;
  replyTimeoutMs?: number;
  // How long to wait for a write limit large enough for a packet, right after connecting.
  writeLimitWaitMs?: number;
}

const MAX_RESTARTS = 3;
const WRITE_POLL_MS = 20;

export class PlaudSession {
  private readonly inbox = new PacketInbox();
  private cipher: PlaudCipher | null = null;
  private sendTail: Promise<void> = Promise.resolve();
  private sizes = new Map<number, number>();
  private unsubscribe: () => void = () => undefined;
  protocolVersion = 0;

  private constructor(
    private readonly link: BleLink,
    private readonly options: Required<PlaudSessionOptions>,
  ) {}

  static async connect(
    link: BleLink,
    keys: PlaudKeys,
    options: PlaudSessionOptions = {},
  ): Promise<PlaudSession> {
    const session = new PlaudSession(link, {
      now: () => Math.floor(Date.now() / 1000),
      replyTimeoutMs: 10_000,
      writeLimitWaitMs: 3_000,
      ...options,
      bindToken: options.bindToken ?? keys.bindToken,
    });
    try {
      session.listen();
      await session.unlock(keys);
      await session.handshake();
      return session;
    } catch (error) {
      await session.close();
      throw error;
    }
  }

  async close(): Promise<void> {
    this.unsubscribe();
    await this.link.close();
  }

  async list(): Promise<PlaudRecording[]> {
    this.inbox.clear();
    await this.send(buildSessionList(this.options.now()));
    const recordings: PlaudRecording[] = [];
    const seen = new Set<number>();
    let total: number | null = null;
    while (total === null || recordings.length < total) {
      const packet = await this.waitCommand([CMD_GET_SESSIONS]);
      const page = parseSessionListPage(packet, this.protocolVersion);
      total ??= page.total;
      if (page.firstIndex !== recordings.length) continue;
      for (const entry of page.entries) {
        if (!seen.has(entry.sessionId)) {
          seen.add(entry.sessionId);
          recordings.push({ id: entry.sessionId, size: entry.size });
          this.sizes.set(entry.sessionId, entry.size);
        }
      }
      if (page.entries.length === 0) break;
    }
    return recordings;
  }

  // Streams a recording from fromOffset to its end. onChunk gets each chunk and its offset in
  // order, so the caller can save progress and resume after a disconnect. A gap or a stall
  // restarts the transfer from the last good byte, a few times.
  async download(
    id: number,
    fromOffset: number,
    onChunk: (chunk: Uint8Array, offset: number) => void,
    signal?: AbortSignal,
  ): Promise<PlaudDownloadResult> {
    const size = this.sizes.get(id) ?? (await this.sizeOf(id));
    let position = fromOffset;
    let restarts = 0;
    let progressAtRestart = position;
    while (true) {
      let outcome: PullOutcome = { kind: 'gap' };
      if (position < size) {
        try {
          outcome = await this.pullRange(id, position, size, signal, (chunk) => {
            onChunk(chunk, position);
            position += chunk.length;
          });
        } catch (error) {
          if (error instanceof PlaudCancelledError) {
            await this.stopTransfer();
            throw error;
          }
          if (!(error instanceof PlaudTimeoutError)) throw error;
        }
      } else {
        outcome = { kind: 'finished', crc: null };
      }
      if (position > size)
        throw new PlaudProtocolError(`Download overran: got ${position} of ${size} bytes`);
      if (outcome.kind === 'finished' && position === size)
        return { bytes: size, tailCrc: outcome.crc };
      if (position > progressAtRestart) {
        restarts = 0;
        progressAtRestart = position;
      }
      restarts += 1;
      if (restarts > MAX_RESTARTS) {
        throw new PlaudProtocolError(`Incomplete download: got ${position} of ${size} bytes`);
      }
      await this.stopTransfer();
    }
  }

  // Command 30. Only PlaudSource calls this, behind the per-device delete switch, after the copy is verified.
  async delete(id: number): Promise<void> {
    this.inbox.clear();
    await this.send(buildDelete(id));
    const reply = await this.waitCommand([CMD_DELETE_RSP]);
    // TODO: the delete reply layout is unverified on a real device; byte 3 is read as the status.
    const status = reply.length > 3 ? reply[3] : 0;
    if (status !== 0)
      throw new PlaudRefusedError(`The device did not delete the recording (status ${status})`);
    this.sizes.delete(id);
  }

  private async sizeOf(id: number): Promise<number> {
    const found = (await this.list()).find((r) => r.id === id);
    if (!found) throw new PlaudProtocolError(`The device has no recording ${id}`);
    return found.size;
  }

  private async pullRange(
    id: number,
    from: number,
    size: number,
    signal: AbortSignal | undefined,
    append: (chunk: Uint8Array) => void,
  ): Promise<PullOutcome> {
    this.inbox.clear();
    await this.send(buildSyncStart(id, from, size));
    const head = await this.waitCommand([CMD_SYNC_START], signal);
    if (head.length > 7 && head[7] > 0)
      throw new PlaudRefusedError(`The device refused the sync (status ${head[7]})`);
    let position = from;
    while (true) {
      if (signal?.aborted) throw new PlaudCancelledError();
      const packet = await this.nextPacket(signal);
      if (commandOf(packet) === CMD_SYNC_TAIL) {
        return { kind: 'finished', crc: packet.length >= 9 ? readU16(packet, 7) : null };
      }
      if (packet[0] !== PACKET_DATA) continue;
      const data = parseDataPacket(packet, this.protocolVersion);
      if (!data) continue;
      if (data.kind === 'end') return { kind: 'finished', crc: null };
      if (data.sessionId !== null && data.sessionId !== id) continue;
      if (data.offset < position) continue; // a repeat
      if (data.offset > position) return { kind: 'gap' }; // a packet went missing
      append(data.bytes);
      position += data.bytes.length;
    }
  }

  private async stopTransfer(): Promise<void> {
    try {
      await this.send(buildSyncStop());
      await this.waitCommand([CMD_SYNC_STOP_RSP], undefined, 5_000);
    } catch (error) {
      if (!(error instanceof PlaudTimeoutError)) throw error;
    }
    this.inbox.clear();
  }

  private listen(): void {
    this.unsubscribe = this.link.subscribe((wire) => {
      if (!this.cipher) {
        this.inbox.push(wire.slice());
        return;
      }
      try {
        const inner = this.cipher.open(wire);
        if (inner) this.inbox.push(inner.slice());
      } catch {
        this.inbox.push(new PlaudAuthTagError());
      }
    });
  }

  private async unlock(keys: PlaudKeys): Promise<void> {
    const signature = Uint8Array.from(atob(keys.snSignature), (c) => c.charCodeAt(0));
    const privateKey = parsePrivateKey(keys.accountPrivateKeyPem);
    for (const chunk of buildFeChunks(FE10, signature)) await this.send(chunk);

    const parts = new Map<number, Uint8Array>();
    let total = 0;
    let sentPublicKey = false;
    try {
      while (total === 0 || parts.size < total) {
        const packet = await this.inbox.next(this.options.replyTimeoutMs);
        if (packet.length >= 2 && readU16(packet, 0) === FE30)
          throw new UnsupportedProtocolError(30);
        const chunk = parseFeChunk(packet);
        if (!chunk) continue;
        if (chunk.cmd === FE11 && !sentPublicKey) {
          sentPublicKey = true;
          const pem = forge.pki.publicKeyToPem(
            forge.pki.setRsaPublicKey(privateKey.n, privateKey.e),
          );
          for (const part of buildFeChunks(FE12, new TextEncoder().encode(pem)))
            await this.send(part);
        } else if (chunk.cmd === FE12) {
          total = chunk.total;
          parts.set(chunk.index, chunk.data);
        }
      }
    } catch (error) {
      if (error instanceof PlaudTimeoutError) {
        throw new PlaudUnlockError(
          `The device did not send a session key (got ${parts.size} of ${total || '?'} parts)`,
        );
      }
      throw error;
    }

    const wrapped = concat(...[...parts.keys()].sort((a, b) => a - b).map((k) => parts.get(k)!));
    let plain: Uint8Array;
    try {
      plain = fromBinaryString(privateKey.decrypt(toBinaryString(wrapped), 'RSAES-PKCS1-V1_5'));
    } catch {
      throw new PlaudUnlockError(
        'Could not decrypt the session key: the device may hold a different account key',
      );
    }
    const secret = parseSessionSecret(plain);
    if (!secret) throw new PlaudUnlockError('The session key failed its check');
    this.cipher = new PlaudCipher(secret);
  }

  private async handshake(): Promise<void> {
    // The version is not known before the reply, so the first handshake uses the 32-character token.
    await this.send(buildHandshake(this.options.bindToken, 20, false));
    let reply = await this.waitCommand([CMD_HANDSHAKE, CMD_GET_SSN]);
    if (commandOf(reply) === CMD_GET_SSN) {
      await this.send(buildHandshake(this.options.bindToken, 20, true));
      reply = await this.waitCommand([CMD_HANDSHAKE]);
    }
    const { status, protocolVersion } = parseHandshakeReply(reply);
    if (status !== 0) throw new PlaudHandshakeError(status);
    if (protocolVersion >= 30) throw new UnsupportedProtocolError(protocolVersion);
    this.protocolVersion = protocolVersion;
  }

  private nextPacket(signal?: AbortSignal, timeoutMs = 20_000): Promise<Uint8Array> {
    return this.inbox.next(timeoutMs, signal);
  }

  private async waitCommand(
    commands: number[],
    signal?: AbortSignal,
    timeoutMs?: number,
  ): Promise<Uint8Array> {
    const deadline = Date.now() + (timeoutMs ?? this.options.replyTimeoutMs);
    while (true) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new PlaudTimeoutError('Timed out waiting for the device');
      const packet = await this.inbox.next(remaining, signal);
      const cmd = commandOf(packet);
      if (cmd !== null && commands.includes(cmd)) return packet;
    }
  }

  // Sends run one at a time in call order: each encrypted packet carries the next sequence number,
  // and the device drops a packet whose number is lower than one it has seen.
  private send(packet: Uint8Array): Promise<void> {
    const run = this.sendTail.then(() => this.sendNow(packet));
    this.sendTail = run.catch(() => undefined);
    return run;
  }

  private async sendNow(packet: Uint8Array): Promise<void> {
    const wire = this.cipher ? this.cipher.seal(packet) : packet;
    // Right after connecting the MTU exchange may still be running and the write limit is 20 bytes.
    // A longer write is dropped by the device, which then never answers.
    let waited = 0;
    while (wire.length > this.link.maxWrite) {
      if (waited >= this.options.writeLimitWaitMs) {
        throw new PlaudProtocolError(
          `The link accepts writes of ${this.link.maxWrite} bytes; a packet needs ${wire.length}`,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, WRITE_POLL_MS));
      waited += WRITE_POLL_MS;
    }
    await this.link.write(wire, { withResponse: false });
  }
}

type PullOutcome = { kind: 'finished'; crc: number | null } | { kind: 'gap' };

function parsePrivateKey(pem: string): forge.pki.rsa.PrivateKey {
  try {
    return forge.pki.privateKeyFromPem(pem) as forge.pki.rsa.PrivateKey;
  } catch {
    throw new PlaudUnlockError('The saved account private key is not a valid PEM');
  }
}
