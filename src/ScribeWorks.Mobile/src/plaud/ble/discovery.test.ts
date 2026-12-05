import { describe, expect, it } from 'vitest';
import type { DiscoveredDevice } from '../../core/sources/DeviceSource';
import { serialFromManufacturerData } from '../protocol/codec';
import {
  createPlaudDiscovery,
  firmwareFromManufacturerData,
  protocolFromManufacturerData,
  type PlaudAddresses,
  type ScanPort,
  type ScannedDevice,
} from './discovery';
import { PLAUD_ADVERT_SERVICE, toBase64 } from './plxBleLink';

// Joel's Note Pro (firmware 1.7), read over adb on 2026-12-05, as Android gives it (no company id).
const NOTE_PRO = Uint8Array.from([
  0x02, 0x71, 0x03, 0x04, 0x56, 0x00, 0x07, 0x01, 0x08, 0x88, 0x10, 0xb3, 0x02, 0x80, 0x25, 0x33,
  0x74, 0x44, 0x14, 0x00, 0x04, 0x01, 0x01,
]);
const SERIAL = '8810B30280253374';

function scanner() {
  let listener: ((error: Error | null, device: ScannedDevice | null) => void) | undefined;
  const calls = { uuids: [] as string[][], stopped: 0 };
  const port: ScanPort = {
    startDeviceScan: (uuids, _options, l) => {
      calls.uuids.push(uuids);
      listener = l;
    },
    stopDeviceScan: () => void (calls.stopped += 1),
  };
  const advert = (id: string, data: Uint8Array | null, rssi = -60): ScannedDevice => ({
    id,
    name: 'Plaud Note Pro',
    localName: null,
    rssi,
    manufacturerData: data && toBase64(data),
  });
  return { port, calls, advert, emit: (device: ScannedDevice) => listener?.(null, device) };
}

describe('discovery', () => {
  it('discovery: keys devices by serial with protocol version', async () => {
    const { port, calls, emit, advert } = scanner();
    const addresses: PlaudAddresses = new Map();
    const found: DiscoveredDevice[] = [];
    const abort = new AbortController();

    const scanning = createPlaudDiscovery({ scanner: port, addresses }).scan(abort.signal, (d) =>
      found.push(d),
    );
    emit(advert('F9:2D:E8:64:05:BD', NOTE_PRO));
    // iOS hands the company id over with the data, and a new random address for the same recorder.
    emit(advert('A1B2', Uint8Array.from([0x5d, 0x00, ...NOTE_PRO])));
    emit(advert('C0FFEE', Uint8Array.from([1, 2, 3, 4, 5])));
    emit(advert('NO-DATA', null));
    abort.abort();
    await scanning;

    expect(calls.uuids).toEqual([[PLAUD_ADVERT_SERVICE]]);
    expect(
      found.map((d) => ({ id: d.id, protocolVersion: d.protocolVersion, kind: d.sourceKind })),
    ).toEqual([
      { id: SERIAL, protocolVersion: 20, kind: 'plaud' },
      { id: SERIAL, protocolVersion: 20, kind: 'plaud' },
    ]);
    expect(found[0].name).toBe('Plaud Note Pro');
    expect(found[0].rssi).toBe(-60);
    expect(addresses.get(SERIAL)).toBe('A1B2');
    expect(calls.stopped).toBe(1);
  });

  it('discovery: reads the real Note Pro advertisement', () => {
    expect(serialFromManufacturerData(NOTE_PRO, 'android')).toBe(SERIAL);
    expect(protocolFromManufacturerData(NOTE_PRO)).toBe(20);
    expect(firmwareFromManufacturerData(NOTE_PRO)).toBe('1.7');
    expect(firmwareFromManufacturerData(Uint8Array.from([0x5d, 0x00, ...NOTE_PRO]))).toBe('1.7');
  });

  it('discovery: reports serial and firmware on the discovered device', async () => {
    const { port, emit, advert } = scanner();
    const found: DiscoveredDevice[] = [];
    const abort = new AbortController();
    const scanning = createPlaudDiscovery({ scanner: port, addresses: new Map() }).scan(
      abort.signal,
      (d) => found.push(d),
    );
    emit(advert('F9:2D:E8:64:05:BD', NOTE_PRO));
    abort.abort();
    await scanning;
    expect(found[0].serial).toBe(SERIAL);
    expect(found[0].firmware).toBe('1.7');
  });

  it('discovery: firmware is unknown when the version field is not 4 bytes', () => {
    const odd = Uint8Array.from([0x02, 0x71, 0x03, 0x02, 0x07, 0x01]);
    expect(firmwareFromManufacturerData(odd)).toBeUndefined();
  });

  it('discovery: protocol is unknown without the 0x44 marker after the serial', () => {
    const noMarker = NOTE_PRO.slice();
    noMarker[17] = 0x45;
    expect(protocolFromManufacturerData(noMarker)).toBeUndefined();
    expect(protocolFromManufacturerData(NOTE_PRO.slice(0, 18))).toBeUndefined();
  });
});
