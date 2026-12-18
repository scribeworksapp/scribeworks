export interface PowerPolicy {
  // Battery level, 0 to 1.
  readonly level: number;
  readonly charging: boolean;
  // Reads the battery now. Resolves once level and charging are current; a failed read keeps the last ones.
  refresh(): Promise<void>;
  subscribe(listener: () => void): () => void;
}
