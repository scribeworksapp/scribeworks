// A planted bad rule for replay.py: two voices of one window are never joined. The clustering is the app's average
// linkage with one difference: a pair of clusters that both hold a voice of the same window is never merged. The fold of
// tiny clusters, the People cut and the numbering are the app's own functions. The labelling of the turns is copied from
// joinWindows in core/speakers/speakerJoin.ts, which has no way to take clusters from outside.
import {
  cutClusters,
  foldTinyClusters,
  numberSpeakers,
  type Cluster,
  type JoinResult,
  type JoinWindowsOptions,
  type LocalSpeaker,
} from '../../../../src/ScribeWorks.Mobile/src/core/speakers/speakerJoin';
import type { WindowResult } from '../../../../src/ScribeWorks.Mobile/src/core/speakers/Diarizer';

const dot = (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * (b[i] ?? 0), 0);
const cosine = (a: number[], b: number[]) => dot(a, b) / (Math.sqrt(dot(a, a) * dot(b, b)) || 1);

function joinApart(speakers: LocalSpeaker[], threshold: number): Cluster[] {
  const sims = speakers.map((a) => speakers.map((b) => cosine(a.centroid ?? [], b.centroid ?? [])));
  let clusters: Cluster[] = speakers.map((_, i) => [i]);
  const together = (a: Cluster, b: Cluster) => a.some((i) => b.some((j) => speakers[i]?.window === speakers[j]?.window));
  const likeness = (a: Cluster, b: Cluster) =>
    a.reduce((sum, i) => sum + b.reduce((row, j) => row + (sims[i]?.[j] ?? 0), 0), 0) / (a.length * b.length);
  for (;;) {
    let best = -Infinity;
    let pair: [number, number] | null = null;
    for (let i = 0; i < clusters.length; i += 1) {
      for (let j = i + 1; j < clusters.length; j += 1) {
        const a = clusters[i] ?? [];
        const b = clusters[j] ?? [];
        if (together(a, b)) continue;
        const s = likeness(a, b);
        if (s > best) {
          best = s;
          pair = [i, j];
        }
      }
    }
    if (!pair || best < threshold) return clusters;
    const [i, j] = pair;
    const merged = [...(clusters[i] ?? []), ...(clusters[j] ?? [])];
    clusters = [...clusters.filter((_, k) => k !== i && k !== j), merged];
  }
}

export function joinWindows(windows: WindowResult[], options: JoinWindowsOptions): JoinResult {
  const ordered = [...windows].sort((a, b) => a.index - b.index);
  const locals: LocalSpeaker[] = ordered.flatMap((w) =>
    w.speakers.flatMap((s) =>
      s.centroid ? [{ window: w.index, speaker: s.local, centroid: s.centroid, speechSeconds: s.speechMs / 1000 }] : [],
    ),
  );
  const folded = foldTinyClusters(joinApart(locals, options.threshold), locals, options);
  const clusters = cutClusters(folded, locals, options.numClusters ?? 0);
  const clusterOf = new Map<string, number>();
  clusters.forEach((cluster, k) => {
    for (const i of cluster) clusterOf.set(`${locals[i]?.window}:${locals[i]?.speaker}`, k);
  });

  const all = ordered
    .flatMap((w) => w.turns.map((t) => ({ startMs: t.startMs, endMs: t.endMs, key: `${w.index}:${t.local}` })))
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const anchors = all.flatMap((t) => {
    const speaker = clusterOf.get(t.key);
    return speaker === undefined ? [] : [{ startMs: t.startMs, endMs: t.endMs, speaker }];
  });
  const turns = all.map((t) => {
    let speaker = clusterOf.get(t.key);
    if (speaker === undefined) {
      let nearest = Infinity;
      speaker = 0;
      for (const a of anchors) {
        const gap = Math.max(0, t.startMs - a.endMs, a.startMs - t.endMs);
        if (gap < nearest) {
          nearest = gap;
          speaker = a.speaker;
        }
      }
    }
    return { startMs: t.startMs, endMs: t.endMs, speaker };
  });
  const numbers = numberSpeakers(clusters.length > 0 ? clusters : [[]], turns);
  return {
    turns: turns.map((t) => ({ ...t, speaker: numbers[t.speaker] ?? 0 })),
    count: new Set(turns.map((t) => t.speaker)).size,
    speakerOf: new Map([...clusterOf].map(([key, k]) => [key, numbers[k] ?? 0])),
  };
}
