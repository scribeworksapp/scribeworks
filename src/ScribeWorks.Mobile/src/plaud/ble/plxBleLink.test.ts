import { describe, expect, it } from 'vitest';
import {
  PLAUD_NOTIFY,
  PLAUD_SERVICE,
  PLAUD_WRITE,
  PlaudLinkClosedError,
  fromBase64,
  openPlxBleLink,
  toBase64,
  type PlxManagerPort,
} from './plxBleLink';

function fakeManager(mtu: number, mtuAfterConnect = mtu) {
  const log: string[] = [];
  let notify: ((error: Error | null, c: { value: string | null } | null) => void) | undefined;
  let disconnect: (() => void) | undefined;
  let currentMtu = mtu;
  const manager: PlxManagerPort = {
    connectToDevice: async (id, options) => {
      log.push(`connect ${id} ${JSON.stringify(options ?? {})}`);
      return { mtu };
    },
    discoverAllServicesAndCharacteristicsForDevice: async () => void log.push('discover'),
    requestMTUForDevice: async () => {
      currentMtu = mtuAfterConnect;
      return { mtu: currentMtu };
    },
    monitorCharacteristicForDevice: (_id, service, characteristic, listener) => {
      log.push(`monitor ${service} ${characteristic}`);
      notify = listener;
      return { remove: () => void log.push('unmonitor') };
    },
    writeCharacteristicWithoutResponseForDevice: async (_id, _s, characteristic, base64) =>
      void log.push(`write-no-response ${characteristic} ${fromBase64(base64).length}`),
    writeCharacteristicWithResponseForDevice: async (_id, _s, characteristic, base64) =>
      void log.push(`write-response ${characteristic} ${fromBase64(base64).length}`),
    cancelDeviceConnection: async () => void log.push('cancel'),
    onDeviceDisconnected: (_id, listener) => {
      disconnect = listener;
      return { remove: () => undefined };
    },
  };
  return {
    manager,
    log,
    notify: (b: Uint8Array) => notify?.(null, { value: toBase64(b) }),
    drop: () => disconnect?.(),
  };
}

describe('plxBleLink', () => {
  it('plxBleLink: Android asks for MTU 247 and writes up to MTU minus 3 without response', async () => {
    const { manager, log, notify, drop } = fakeManager(247);

    const link = await openPlxBleLink(manager, 'AA:BB', { platform: 'android' });

    expect(log[0]).toBe('connect AA:BB {"requestMTU":247}');
    expect(link.maxWrite).toBe(244);
    const heard: number[][] = [];
    link.subscribe((bytes) => heard.push([...bytes]));
    notify(Uint8Array.from([1, 2, 3]));
    expect(heard).toEqual([[1, 2, 3]]);
    await link.write(Uint8Array.of(9, 9), { withResponse: false });
    expect(log).toContain(`monitor ${PLAUD_SERVICE} ${PLAUD_NOTIFY}`);
    expect(log).toContain(`write-no-response ${PLAUD_WRITE} 2`);
    drop();
    await expect(link.write(Uint8Array.of(1), { withResponse: false })).rejects.toBeInstanceOf(
      PlaudLinkClosedError,
    );
  });

  it('plxBleLink: iOS waits for the write limit to grow, then falls back to write with response', async () => {
    const grows = fakeManager(23, 185);
    const grown = await openPlxBleLink(grows.manager, 'uuid', {
      platform: 'ios',
      waitMs: 500,
      pollMs: 5,
    });
    expect(grown.maxWrite).toBe(20);
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(grown.maxWrite).toBe(182);
    await grown.write(Uint8Array.of(1), { withResponse: false });
    expect(grows.log.at(-1)).toBe(`write-no-response ${PLAUD_WRITE} 1`);

    const stuck = fakeManager(23);
    const link = await openPlxBleLink(stuck.manager, 'uuid', {
      platform: 'ios',
      waitMs: 30,
      pollMs: 5,
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(link.maxWrite).toBe(512);
    await link.write(new Uint8Array(300), { withResponse: false });
    expect(stuck.log.at(-1)).toBe(`write-response ${PLAUD_WRITE} 300`);
    expect(stuck.log[0]).toBe('connect uuid {}');
  });

  it('plxBleLink: a failed cancel after a failed discovery keeps the discovery error', async () => {
    const { manager } = fakeManager(247);
    manager.discoverAllServicesAndCharacteristicsForDevice = async () => {
      throw new Error('discovery failed');
    };
    manager.cancelDeviceConnection = async () => {
      throw new Error('cancel failed');
    };

    await expect(openPlxBleLink(manager, 'AA:BB', { platform: 'android' })).rejects.toThrow(
      'discovery failed',
    );
  });
});
