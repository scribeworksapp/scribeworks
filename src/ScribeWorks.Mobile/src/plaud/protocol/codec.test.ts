import { describe, expect, it } from 'vitest';
import { buildHandshake, parseHandshakeReply, serialFromManufacturerData } from './codec';

const hexToBytes = (hex: string) => Uint8Array.from(hex.match(/../g)!.map((h) => parseInt(h, 16)));

describe('serial', () => {
  // [n][project][L][version][S][serial]
  const body = [3, 1, 2, 3, 2, 9, 9, 8, 0x88, 0x10, 0, 0, 0, 0, 0, 0x01];

  it('serial: iOS and Android offsets', () => {
    expect(serialFromManufacturerData(Uint8Array.from([0x5d, 0x00, ...body]), 'ios')).toBe(
      '8810000000000001',
    );
    expect(serialFromManufacturerData(Uint8Array.from(body), 'android')).toBe('8810000000000001');
  });

  it('serial: no serial in unrelated data', () => {
    expect(serialFromManufacturerData(Uint8Array.from([1, 2, 3, 4, 5]), 'android')).toBeNull();
  });
});

describe('handshake', () => {
  it('handshake: reads protocol version', () => {
    // The reply a real Note Pro sent (protocol 20, 5:30 timezone).
    const reply = hexToBytes('010100001400051e0101000156000701');
    expect(parseHandshakeReply(reply)).toEqual({ status: 0, protocolVersion: 20 });
  });

  it('handshake: builds the token padded to 32 characters', () => {
    const packet = buildHandshake('abc', 20, false);
    expect(Array.from(packet.subarray(0, 6))).toEqual([1, 1, 0, 2, 0, 0]);
    expect(new TextDecoder().decode(packet.subarray(6))).toBe('abc' + '0'.repeat(29));
  });
});
