// The app switch for haptics (SCR-1133 D8): on by default, kept on the phone.
export interface HapticsSettings {
  isEnabled(): Promise<boolean>;
  setEnabled(on: boolean): Promise<void>;
  // Called after every change to the switch.
  subscribe(listener: () => void): () => void;
}
