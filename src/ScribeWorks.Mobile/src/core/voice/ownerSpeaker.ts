// The speaker that is the phone's owner, by cosine against the owner's print, or null.
export function ownerSpeaker(
  speakerCentroids: Map<number, Float32Array>,
  print: Float32Array,
  rules: { matchAt: number; marginAt: number },
): { number: number; score: number } | null {
  // TODO: pick the owner among the speakers
  void speakerCentroids;
  void print;
  void rules;
  return null;
}
