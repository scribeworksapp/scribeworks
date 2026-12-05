export interface BleLink {
  // Largest write the link accepts, in bytes.
  maxWrite: number;
  write(bytes: Uint8Array, options: { withResponse: boolean }): Promise<void>;
  // Notifications from the device.
  subscribe(listener: (bytes: Uint8Array) => void): () => void;
  close(): Promise<void>;
}
