import type { SourceKind } from './types';

export interface DiscoveredDevice {
  sourceKind: SourceKind;
  id: string;
  name: string;
  protocolVersion?: number;
  // Read from the advertisement when the device sends them, e.g. "8810B30280253374" and "1.7".
  serial?: string;
  firmware?: string;
  rssi?: number;
}

export interface DeviceDiscovery {
  scan(signal: AbortSignal, onFound: (device: DiscoveredDevice) => void): Promise<void>;
}

export interface DeviceRecordingItem {
  externalId: string;
  recordedAt: string;
  durationMs: number;
  sizeBytes: number;
  copied: boolean;
}

// index is 1-based over the recordings being copied.
export interface SyncProgress {
  index: number;
  total: number;
  externalId: string;
  bytesDone: number;
  bytesTotal: number;
}

export interface DeviceInfo {
  batteryPct?: number;
  storageUsedPct?: number;
  firmware?: string;
}

export interface DeviceSettings {
  deleteAfterCopy: boolean;
  backgroundCopy: boolean;
}

export interface DeviceCredentials {
  email: string;
  password: string;
}

export interface DeviceSource {
  kind: SourceKind;
  id: string;
  name: string;
  protocolVersion: number;
  supported: boolean;
  unlocked: boolean;
  info(): Promise<DeviceInfo>;
  unlock(credentials: DeviceCredentials): Promise<void>;
  list(): Promise<DeviceRecordingItem[]>;
  syncNew(signal: AbortSignal, onProgress: (p: SyncProgress) => void): Promise<{ copied: number }>;
  settings(): DeviceSettings;
  setSettings(patch: Partial<DeviceSettings>): Promise<void>;
  forget(): Promise<void>;
  // Fires when `unlocked`, settings or sync state change.
  subscribe(listener: () => void): () => void;
}

export interface DeviceSourcesRegistry {
  list(): DeviceSource[];
  get(id: string): DeviceSource | undefined;
  // Idempotent on id.
  add(discovered: DiscoveredDevice): DeviceSource;
  // Fires when a source is added, forgotten or changes settings.
  subscribe(listener: () => void): () => void;
}
