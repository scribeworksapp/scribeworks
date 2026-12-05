import type { BleLink } from '../../core/plaud/BleLink';
import type { BlePlatform } from '../protocol/codec';

// The service a Plaud recorder advertises, and the GATT service and characteristics it serves (16-bit UUIDs in their
// 128-bit form).
export const PLAUD_ADVERT_SERVICE = '0000504c-0000-1000-8000-00805f9b34fb';
export const PLAUD_SERVICE = '00001910-0000-1000-8000-00805f9b34fb';
export const PLAUD_NOTIFY = '00002bb0-0000-1000-8000-00805f9b34fb';
export const PLAUD_WRITE = '00002bb1-0000-1000-8000-00805f9b34fb';

// The MTU asked for on Android; a write carries the MTU less the 3-byte ATT header.
export const REQUESTED_MTU = 247;
const ATT_HEADER = 3;
// The largest packet PlaudSession sends is about 140 bytes. On iOS the link waits for the write limit to reach this.
const WANTED_WRITE = 160;
const IOS_WAIT_MS = 2_000;
const IOS_POLL_MS = 100;
// With response, iOS splits a long write itself, up to this many bytes.
const WRITE_WITH_RESPONSE_LIMIT = 512;

// The part of react-native-ble-plx's BleManager the link uses, so tests stand in a fake.
export interface PlxManagerPort {
  connectToDevice(id: string, options?: { requestMTU?: number }): Promise<{ mtu: number }>;
  discoverAllServicesAndCharacteristicsForDevice(id: string): Promise<unknown>;
  requestMTUForDevice(id: string, mtu: number): Promise<{ mtu: number }>;
  monitorCharacteristicForDevice(
    id: string,
    service: string,
    characteristic: string,
    listener: (error: Error | null, characteristic: { value: string | null } | null) => void,
  ): { remove(): void };
  writeCharacteristicWithoutResponseForDevice(
    id: string,
    service: string,
    characteristic: string,
    base64: string,
  ): Promise<unknown>;
  writeCharacteristicWithResponseForDevice(
    id: string,
    service: string,
    characteristic: string,
    base64: string,
  ): Promise<unknown>;
  cancelDeviceConnection(id: string): Promise<unknown>;
  onDeviceDisconnected(id: string, listener: () => void): { remove(): void };
}

export class PlaudLinkClosedError extends Error {
  constructor() {
    super('The Bluetooth connection to the recorder was lost');
    this.name = 'PlaudLinkClosedError';
  }
}

export interface PlxBleLinkOptions {
  platform: BlePlatform;
  // iOS only: how long to wait for the write limit to grow, and how often to look.
  waitMs?: number;
  pollMs?: number;
}

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

// Connects and subscribes to the notify characteristic, then returns at once: the Note drops a connection that has not
// authenticated after 5 to 14 seconds, so the caller starts its handshake right away and nothing else is read first.
// The write limit may still be growing on return; `maxWrite` is read live, as PlaudSession expects.
export async function openPlxBleLink(
  manager: PlxManagerPort,
  deviceId: string,
  { platform, waitMs = IOS_WAIT_MS, pollMs = IOS_POLL_MS }: PlxBleLinkOptions,
): Promise<BleLink> {
  const device = await manager.connectToDevice(
    deviceId,
    platform === 'android' ? { requestMTU: REQUESTED_MTU } : undefined,
  );
  let closed = false;
  let withResponse = false;
  let maxWrite = Math.max(ATT_HEADER + 17, device.mtu - ATT_HEADER);
  const listeners = new Set<(bytes: Uint8Array) => void>();

  const disconnected = manager.onDeviceDisconnected(deviceId, () => {
    closed = true;
  });
  try {
    await manager.discoverAllServicesAndCharacteristicsForDevice(deviceId);
  } catch (error) {
    disconnected.remove();
    // A failed cancel must not hide the error that made us cancel.
    await manager.cancelDeviceConnection(deviceId).catch(() => undefined);
    throw error;
  }
  const monitor = manager.monitorCharacteristicForDevice(
    deviceId,
    PLAUD_SERVICE,
    PLAUD_NOTIFY,
    (error, characteristic) => {
      if (error || !characteristic?.value) return;
      const bytes = fromBase64(characteristic.value);
      listeners.forEach((listener) => listener(bytes));
    },
  );
  const release = () => {
    closed = true;
    monitor.remove();
    disconnected.remove();
    listeners.clear();
  };

  if (platform === 'ios' && maxWrite < WANTED_WRITE) {
    void growWriteLimit();
  }

  // iOS does not take an MTU request, but the limit it reports grows after connecting. After waitMs, a limit that is
  // still too small is replaced by writes with response, which iOS splits itself.
  async function growWriteLimit(): Promise<void> {
    for (let waited = 0; waited < waitMs && !closed; waited += pollMs) {
      await new Promise((resolve) => setTimeout(resolve, pollMs));
      try {
        const current = await manager.requestMTUForDevice(deviceId, REQUESTED_MTU);
        maxWrite = Math.max(maxWrite, current.mtu - ATT_HEADER);
      } catch {
        return;
      }
      if (maxWrite >= WANTED_WRITE) return;
    }
    if (!closed && maxWrite < WANTED_WRITE) {
      withResponse = true;
      maxWrite = WRITE_WITH_RESPONSE_LIMIT;
    }
  }

  return {
    get maxWrite() {
      return maxWrite;
    },
    async write(bytes, options) {
      if (closed) throw new PlaudLinkClosedError();
      const base64 = toBase64(bytes);
      if (withResponse || options.withResponse) {
        await manager.writeCharacteristicWithResponseForDevice(
          deviceId,
          PLAUD_SERVICE,
          PLAUD_WRITE,
          base64,
        );
      } else {
        await manager.writeCharacteristicWithoutResponseForDevice(
          deviceId,
          PLAUD_SERVICE,
          PLAUD_WRITE,
          base64,
        );
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async close() {
      release();
      await manager.cancelDeviceConnection(deviceId).catch(() => undefined);
    },
  };
}
