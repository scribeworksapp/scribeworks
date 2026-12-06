// Whether the phone is hot enough that transcription should pause (Android thermal Severe, iOS Serious).
export interface ThermalPolicy {
  readonly hot: boolean;
  subscribe(listener: () => void): () => void;
}
