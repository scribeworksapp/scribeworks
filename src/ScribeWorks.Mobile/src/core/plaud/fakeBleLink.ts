import type { BleLink } from './BleLink';
import type { PlaudKeys } from './PlaudKeys';

export interface FakeBleLink extends BleLink {
  written: { bytes: Uint8Array; withResponse: boolean }[];
  closed: boolean;
  // Delivers a notification to subscribers, as the device would.
  receive(bytes: Uint8Array): void;
}

export function createFakeBleLink(maxWrite = 20): FakeBleLink {
  const listeners = new Set<(bytes: Uint8Array) => void>();
  const fake: FakeBleLink = {
    maxWrite,
    written: [],
    closed: false,
    write: async (bytes, { withResponse }) => {
      fake.written.push({ bytes, withResponse });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    close: async () => {
      fake.closed = true;
    },
    receive: (bytes) => listeners.forEach((l) => l(bytes)),
  };
  return fake;
}

export function createFakePlaudKeys(): PlaudKeys {
  return {
    serial: 'FAKE-0001',
    snSignature: 'fake-signature',
    accountPrivateKeyPem: 'fake-private-key',
    bindToken: 'fake-user'.padEnd(32, '0'),
  };
}
