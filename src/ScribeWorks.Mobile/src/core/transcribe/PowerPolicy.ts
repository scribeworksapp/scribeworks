export interface PowerPolicy {
  // Battery level, 0 to 1.
  readonly level: number;
  readonly charging: boolean;
  subscribe(listener: () => void): () => void;
}
