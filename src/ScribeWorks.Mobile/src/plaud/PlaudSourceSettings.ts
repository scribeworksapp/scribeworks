import { File, Paths } from 'expo-file-system';
import type { DeviceSettings } from '../core/sources/DeviceSource';
import type { DeviceSettingsStore } from './PlaudSource';

type SettingsBySerial = Record<string, DeviceSettings>;

// Every recorder's settings in one JSON file in the app's document folder, keyed by serial.
export function createFileDeviceSettings(): DeviceSettingsStore {
  const file = () => new File(`${Paths.document.uri}plaud-device-settings.json`);
  const read = async (): Promise<SettingsBySerial> => {
    const f = file();
    return f.exists ? (JSON.parse(await f.text()) as SettingsBySerial) : {};
  };
  const write = async (all: SettingsBySerial) => {
    const f = file();
    if (!f.exists) f.create({ intermediates: true });
    await f.write(JSON.stringify(all));
  };
  return {
    load: async (serial) => (await read())[serial] ?? null,
    save: async (serial, settings) => write({ ...(await read()), [serial]: settings }),
    serials: async () => Object.keys(await read()),
    remove: async (serial) => {
      const all = await read();
      delete all[serial];
      await write(all);
    },
  };
}
