function dot(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) sum += (a[i] ?? 0) * (b[i] ?? 0);
  return sum;
}

// The speaker that is the phone's owner, by cosine against the owner's print, or null. Vectors are L2-normalised, so
// cosine is a dot product. A speaker qualifies at matchAt and at marginAt above the next speaker; a lone speaker needs
// only matchAt.
export function ownerSpeaker(
  speakerCentroids: Map<number, Float32Array>,
  print: Float32Array,
  rules: { matchAt: number; marginAt: number },
): { number: number; score: number } | null {
  const scored = [...speakerCentroids].map(([number, centroid]) => ({
    number,
    score: dot(centroid, print),
  }));
  scored.sort((a, b) => b.score - a.score || a.number - b.number);
  const best = scored[0];
  if (!best || best.score < rules.matchAt) return null;
  const next = scored[1];
  if (next && best.score - next.score < rules.marginAt) return null;
  return { number: best.number, score: best.score };
}
