import type { DeviceDiscovery, DiscoveredDevice } from '../../core/sources/DeviceSource';
import { serialFromManufacturerData } from '../protocol/codec';
import { fromBase64, PLAUD_ADVERT_SERVICE } from './plxBleLink';

// What the scan hands over for one advertisement (a react-native-ble-plx Device, narrowed).
export interface ScannedDevice {
  id: string;
  name: string | null;
  localName: string | null;
  rssi: number | null;
  manufacturerData: string | null;
}

export interface ScanPort {
  startDeviceScan(
    serviceUuids: string[],
    options: { allowDuplicates: boolean },
    listener: (error: Error | null, device: ScannedDevice | null) => void,
  ): Promise<void> | void;
  stopDeviceScan(): Promise<void> | void;
}

// The serial, mapped to the id the Bluetooth stack connects by (a MAC address on Android, a UUID on iOS). The
// discovered-device contract carries only the serial.
export type PlaudAddresses = Map<string, string>;

const COMPANY_ID = [0x5d, 0x00];
// A byte that precedes the protocol version after the serial in a Note Pro's advertisement.
const PROTOCOL_MARKER = 0x44;

// Android gives the manufacturer data without the company id and iOS with it. Strip it when it is there.
function withoutCompanyId(bytes: Uint8Array): Uint8Array {
  return bytes.length >= 2 && bytes[0] === COMPANY_ID[0] && bytes[1] === COMPANY_ID[1]
    ? bytes.subarray(2)
    : bytes;
}

// Layout, after the company id: [n][project][L][version][S][serial][0x44][protocol u16 LE][...]. A Note Pro on
// firmware 1.7 sends 44 14 00 after its serial, protocol 20. When the data lacks that shape the version is unknown.
export function protocolFromManufacturerData(bytes: Uint8Array): number | undefined {
  const body = withoutCompanyId(bytes);
  if (body.length < 2) return undefined;
  const versionAt = 1 + body[0];
  const serialAt = versionAt + 1 + (body[versionAt] ?? 0);
  const length = body[serialAt];
  if (!length) return undefined;
  const markerAt = serialAt + 1 + length;
  if (body[markerAt] !== PROTOCOL_MARKER || markerAt + 2 >= body.length) return undefined;
  return body[markerAt + 1] | (body[markerAt + 2] << 8);
}

// The version field is 4 bytes, 56 00 07 01 on firmware 1.7: the last two, read backwards, are major.minor.
// Any other length is unknown.
export function firmwareFromManufacturerData(bytes: Uint8Array): string | undefined {
  const body = withoutCompanyId(bytes);
  if (body.length < 2) return undefined;
  const versionAt = 1 + body[0];
  if (body[versionAt] !== 4 || versionAt + 5 > body.length) return undefined;
  return `${body[versionAt + 4]}.${body[versionAt + 3]}`;
}

export interface PlaudDiscoveryDeps {
  scanner: ScanPort;
  addresses: PlaudAddresses;
}

// Scans for the service a Note advertises (0x504C; the GATT service 0x1910 is not in the advertisement), keys each recorder by the serial in its advertisement and notes its protocol version.
export function createPlaudDiscovery({ scanner, addresses }: PlaudDiscoveryDeps): DeviceDiscovery {
  return {
    scan(signal, onFound) {
      if (signal.aborted) return Promise.resolve();
      return new Promise<void>((resolve, reject) => {
        const stop = () => {
          signal.removeEventListener('abort', stop);
          void Promise.resolve(scanner.stopDeviceScan()).then(resolve, reject);
        };
        signal.addEventListener('abort', stop);
        const started = scanner.startDeviceScan(
          [PLAUD_ADVERT_SERVICE],
          { allowDuplicates: false },
          (error, scanned) => {
            if (error) {
              signal.removeEventListener('abort', stop);
              reject(error);
              return;
            }
            if (!scanned?.manufacturerData) return;
            const data = fromBase64(scanned.manufacturerData);
            const serial = serialFromManufacturerData(withoutCompanyId(data), 'android');
            if (!serial) return;
            addresses.set(serial, scanned.id);
            const firmware = firmwareFromManufacturerData(data);
            const device: DiscoveredDevice = {
              sourceKind: 'plaud',
              id: serial,
              name: scanned.localName ?? scanned.name ?? 'Voice recorder',
              protocolVersion: protocolFromManufacturerData(data),
              serial,
              ...(firmware === undefined ? {} : { firmware }),
              ...(scanned.rssi === null ? {} : { rssi: scanned.rssi }),
            };
            onFound(device);
          },
        );
        void Promise.resolve(started).catch((error) => {
          signal.removeEventListener('abort', stop);
          reject(error);
        });
      });
    },
  };
}
