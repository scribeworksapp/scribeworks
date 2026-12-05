import type { DeviceSettings } from '../core/sources/DeviceSource';
import type { CopyFiles, DeviceSettingsStore } from './PlaudSource';

export interface MemoryCopyFiles extends CopyFiles {
  files: Map<string, Uint8Array>;
}

const join = (a: Uint8Array, b: Uint8Array): Uint8Array => {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
};

// CopyFiles over a Map, for tests of PlaudSource and the device store.
export function createMemoryCopyFiles(): MemoryCopyFiles {
  const files = new Map<string, Uint8Array>();
  return {
    files,
    uriFor: (name, extension) => `mem://plaud/${name}.${extension}`,
    size: async (uri) => files.get(uri)?.length ?? 0,
    append: async (uri, bytes) =>
      void files.set(uri, join(files.get(uri) ?? new Uint8Array(0), bytes)),
    async *read(uri) {
      const bytes = files.get(uri) ?? new Uint8Array(0);
      for (let at = 0; at < bytes.length; at += 1000) yield bytes.subarray(at, at + 1000);
    },
    head: async (uri, length) => (files.get(uri) ?? new Uint8Array(0)).slice(0, length),
    remove: async (uri) => void files.delete(uri),
    partFiles: async (prefix) =>
      [...files.keys()].filter((uri) => uri.endsWith('.part') && uri.includes(`/${prefix}`)),
  };
}

export function createMemoryDeviceSettings(): DeviceSettingsStore & {
  saved: Map<string, DeviceSettings>;
} {
  const saved = new Map<string, DeviceSettings>();
  return {
    saved,
    load: async (serial) => saved.get(serial) ?? null,
    save: async (serial, settings) => void saved.set(serial, settings),
    remove: async (serial) => void saved.delete(serial),
    serials: async () => [...saved.keys()],
  };
}
