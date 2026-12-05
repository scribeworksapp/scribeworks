import type { SourceKind } from '../sources/types';

export interface NearbyDevice {
  sourceKind: SourceKind;
  id: string;
  name: string;
  protocolVersion?: number;
  batteryPct?: number;
  newCount: number;
  state: 'idle' | 'copying';
  // 0 to 1 while copying.
  progress: number;
}

export interface NearbyDevicesStore {
  list(): NearbyDevice[];
  subscribe(listener: () => void): () => void;
}
