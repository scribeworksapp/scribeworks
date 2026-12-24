// SCR-1751: keep similar voices apart. A copy of the app's core/speakers/speakerJoin.ts with one rule added: two clusters
// that hold voices from the same window, where both voices spoke for `apartSeconds` or more in it, join only at a likeness of
// `apartThreshold` or more. Everything else joins at the app's threshold. The People count cut uses made-up speakers with no
// speech, so the rule never touches it: a count set by hand always wins. The rule is marked `SCR-1751` below; the rest is the
// app's code.
import type { WindowResult } from '../../../src/ScribeWorks.Mobile/src/core/speakers/Diarizer';
import {
  FOLD_MIN_SECONDS,
  FOLD_MIN_SHARE,
  JOIN_THRESHOLD,
} from '../../../src/ScribeWorks.Mobile/src/core/speakers/speakerTuning';

// SCR-1751: the two values, as frozen in arms/similar-voices.json.
const DEFAULTS = { apartSeconds: 45, apartThreshold: 0.7 };
let rule = { ...DEFAULTS };

export function configure(options: Record<string, unknown>): void {
  const next = { ...DEFAULTS };
  for (const [key, value] of Object.entries(options)) {
    if (!(key in DEFAULTS)) throw new Error(`similar-voices has no option called ${key}`);
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${key} is a number`);
    next[key as keyof typeof DEFAULTS] = value;
  }
  rule = next;
}

export interface LocalSpeaker {
  /** 0-based window index. */
  window: number;
  /** The window-local cluster index from diarization. */
  speaker: number;
  /** L2-normalised centroid embedding; null when the speaker had no turn long enough to embed (joinWindows leaves it out). */
  centroid: number[] | null;
  /** Seconds of speech in the window. */
  speechSeconds: number;
}

export interface JoinOptions {
  /** Merge while the average cosine similarity of the closest two clusters is at least this (default JOIN_THRESHOLD). */
  threshold?: number;
  /** Merge down to this many clusters instead (ignores threshold). Blank or <= 0: by threshold. */
  numClusters?: number;
}

export interface FoldOptions {
  /** Fold a cluster with less than this share of all speech (default FOLD_MIN_SHARE). */
  minShare?: number;
  /** Fold a cluster with less than this many seconds of speech (default FOLD_MIN_SECONDS). */
  minSeconds?: number;
}

/** A cluster is the indices of its members in the speakers array. */
export type Cluster = number[];

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
}

// SCR-1751: true when some voice of one cluster and some voice of the other are from the same window and both spoke long.
function heldApart(a: Cluster, b: Cluster, speakers: LocalSpeaker[]): boolean {
  const long = (s: LocalSpeaker | undefined): s is LocalSpeaker =>
    s !== undefined && s.speechSeconds >= rule.apartSeconds;
  return a.some((i) => {
    const x = speakers[i];
    return long(x) && b.some((j) => long(speakers[j]) && speakers[j]?.window === x.window);
  });
}

/**
 * Average-linkage (UPGMA) agglomerative clustering on cosine similarity. Similarity between two clusters is the mean
 * pairwise similarity of their members (same as 1 - mean cosine distance).
 */
export function joinSpeakers(speakers: LocalSpeaker[], options: JoinOptions = {}): Cluster[] {
  const threshold = options.threshold ?? JOIN_THRESHOLD;
  const target = options.numClusters && options.numClusters > 0 ? options.numClusters : 0;
  // A speaker with no centroid has nothing to cluster on: joinWindows gives its turns the nearest turn's speaker.
  const embedded = speakers.flatMap((s, i) => (s.centroid ? [i] : []));
  let clusters: Cluster[] = embedded.map((i) => [i]);
  // sim[i][j] for live clusters i, j (indices into clusters, which shrinks as clusters merge).
  let sim: number[][] = embedded.map((a) =>
    embedded.map((b) => cosine(speakers[a]?.centroid ?? [], speakers[b]?.centroid ?? [])),
  );

  while (clusters.length > 1) {
    if (target > 0 && clusters.length <= target) break;
    let bestI = -1;
    let bestJ = -1;
    let best = -Infinity;
    for (let i = 0; i < clusters.length; i += 1) {
      for (let j = i + 1; j < clusters.length; j += 1) {
        const s = sim[i]?.[j] ?? -Infinity;
        if (s > best) {
          // SCR-1751: by likeness (no People count cut), a pair that may not join is passed over, not the end.
          if (target === 0) {
            if (s < threshold) continue;
            const apart = s < rule.apartThreshold;
            if (apart && heldApart(clusters[i] ?? [], clusters[j] ?? [], speakers)) continue;
          }
          best = s;
          bestI = i;
          bestJ = j;
        }
      }
    }
    if (bestI < 0) break; // SCR-1751: no pair is left that may join

    const a = clusters[bestI] ?? [];
    const b = clusters[bestJ] ?? [];
    const merged = [...a, ...b];
    // Lance-Williams update for average linkage.
    const row = clusters.map(
      (_, k) =>
        ((sim[bestI]?.[k] ?? 0) * a.length + (sim[bestJ]?.[k] ?? 0) * b.length) / merged.length,
    );
    const keep = clusters.map((_, k) => k).filter((k) => k !== bestI && k !== bestJ);
    sim = [
      ...keep.map((k) => [...keep.map((l) => sim[k]?.[l] ?? 0), row[k] ?? 0]),
      [...keep.map((k) => row[k] ?? 0), 1],
    ];
    clusters = [...keep.map((k) => clusters[k] ?? []), merged];
  }
  return clusters;
}

function clusterSpeech(cluster: Cluster, speakers: LocalSpeaker[]): number {
  return cluster.reduce((sum, i) => sum + (speakers[i]?.speechSeconds ?? 0), 0);
}

/** Normalised mean of the members' centroids. */
export function clusterCentroid(cluster: Cluster, speakers: LocalSpeaker[]): number[] {
  const dim = speakers[cluster[0] ?? 0]?.centroid?.length ?? 0;
  const sum = new Array<number>(dim).fill(0);
  for (const i of cluster) {
    const c = speakers[i]?.centroid ?? [];
    for (let d = 0; d < dim; d += 1) sum[d] = (sum[d] ?? 0) + (c[d] ?? 0);
  }
  const norm = Math.hypot(...sum) || 1;
  return sum.map((x) => x / norm);
}

/**
 * Cuts clusters to `count` by average linkage on the clusters' centroids (each cluster is one item). Fewer than `count`
 * clusters are kept as they are: a cut never splits.
 */
export function cutClusters(
  clusters: Cluster[],
  speakers: LocalSpeaker[],
  count: number,
): Cluster[] {
  if (count <= 0 || clusters.length <= count) return clusters;
  const items: LocalSpeaker[] = clusters.map((c, k) => ({
    window: 0,
    speaker: k,
    centroid: clusterCentroid(c, speakers),
    speechSeconds: 0,
  }));
  return joinSpeakers(items, { numClusters: count }).map((group) =>
    group.flatMap((k) => clusters[k] ?? []),
  );
}

/**
 * Folds every cluster with less than minShare of all speech or less than minSeconds into the kept cluster whose centroid
 * is nearest. If every cluster is tiny, the one with the most speech is kept. Speakers with no centroid are in no cluster.
 */
export function foldTinyClusters(
  clusters: Cluster[],
  speakers: LocalSpeaker[],
  options: FoldOptions = {},
): Cluster[] {
  const minShare = options.minShare ?? FOLD_MIN_SHARE;
  const minSeconds = options.minSeconds ?? FOLD_MIN_SECONDS;
  if (clusters.length <= 1) return clusters;
  const speech = clusters.map((c) => clusterSpeech(c, speakers));
  const total = speech.reduce((a, b) => a + b, 0);
  const tiny = clusters.map((_, k) => {
    const s = speech[k] ?? 0;
    return s < minSeconds || (total > 0 && s / total < minShare);
  });
  if (tiny.every(Boolean)) {
    const largest = speech.indexOf(Math.max(...speech));
    tiny[largest] = false;
  }
  const keptIndexes = clusters.map((_, k) => k).filter((k) => !tiny[k]);
  const kept = keptIndexes.map((k) => [...(clusters[k] ?? [])]);
  const keptCentroids = keptIndexes.map((k) => clusterCentroid(clusters[k] ?? [], speakers));
  clusters.forEach((cluster, k) => {
    if (!tiny[k]) return;
    const centroid = clusterCentroid(cluster, speakers);
    let nearest = 0;
    let best = -Infinity;
    keptCentroids.forEach((c, m) => {
      const s = cosine(centroid, c);
      if (s > best) {
        best = s;
        nearest = m;
      }
    });
    kept[nearest]?.push(...cluster);
  });
  return kept;
}

/**
 * 1-based speaker numbers in the order of each speaker's first turn (the server's SpeakerResults rule). `turns` carry
 * their cluster index in `speaker`; the result is the number of each cluster by index. A cluster with no turn is
 * numbered after the others.
 */
export function numberSpeakers(
  clusters: Cluster[],
  turns: { startMs: number; endMs: number; speaker: number }[],
): number[] {
  const numbers = new Array<number>(clusters.length).fill(0);
  let next = 1;
  const ordered = [...turns].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  for (const turn of ordered) {
    if (numbers[turn.speaker] === 0) {
      numbers[turn.speaker] = next;
      next += 1;
    }
  }
  return numbers.map((n) => (n === 0 ? next++ : n));
}

export interface JoinWindowsOptions {
  threshold: number;
  /** Merge down to this many clusters instead of stopping at the threshold; null: by threshold. */
  numClusters: number | null;
  minShare: number;
  minSeconds: number;
}

export interface JoinedTurn {
  startMs: number;
  endMs: number;
  speaker: number;
}

export interface JoinResult {
  turns: JoinedTurn[];
  count: number;
  /** Each window speaker with a centroid, keyed "window:local", to its joined speaker, numbered as in turns. */
  speakerOf: Map<string, number>;
}

/** Ms between two turns; 0 when they touch or overlap. */
function gapMs(a: { startMs: number; endMs: number }, b: { startMs: number; endMs: number }) {
  return Math.max(0, a.startMs - b.endMs, b.startMs - a.endMs);
}

/**
 * Window results to recording-wide turns numbered 1..count by first turn.
 *  1. Every window speaker with a centroid is a local speaker; one without is left out of everything below.
 *  2. Join the local speakers by threshold (average linkage on cosine).
 *  3. Fold tiny clusters (D24), counting only the speech of speakers with a centroid.
 *  4. With numClusters set, cut the remaining clusters to that many by average linkage on the clusters' centroids (D39).
 *     Fewer clusters than that stay as they are.
 *  5. A turn of a speaker without a centroid takes the cluster of the nearest turn that has one: smallest gap in time,
 *     overlap is gap 0, a tie goes to the earlier turn (smaller startMs, then endMs, then window order) (D40).
 *     If no turn has a centroid, every turn is one speaker.
 *  6. Number the clusters 1.. by first turn.
 *  speakerOf maps every window speaker that has a centroid ("window:local") to its joined speaker number.
 */
export function joinWindows(windows: WindowResult[], options: JoinWindowsOptions): JoinResult {
  const ordered = [...windows].sort((a, b) => a.index - b.index);
  const locals: LocalSpeaker[] = ordered.flatMap((w) =>
    w.speakers.flatMap((s) =>
      s.centroid
        ? [
            {
              window: w.index,
              speaker: s.local,
              centroid: s.centroid,
              speechSeconds: s.speechMs / 1000,
            },
          ]
        : [],
    ),
  );

  const folded = foldTinyClusters(joinSpeakers(locals, { threshold: options.threshold }), locals, {
    minShare: options.minShare,
    minSeconds: options.minSeconds,
  });
  const clusters = cutClusters(folded, locals, options.numClusters ?? 0);
  const clusterOf = new Map<string, number>();
  clusters.forEach((cluster, k) => {
    for (const i of cluster) {
      const l = locals[i];
      if (l) clusterOf.set(`${l.window}:${l.speaker}`, k);
    }
  });

  const all = ordered
    .flatMap((w) =>
      w.turns.map((t) => ({ startMs: t.startMs, endMs: t.endMs, key: `${w.index}:${t.local}` })),
    )
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const anchors = all.flatMap((t) => {
    const speaker = clusterOf.get(t.key);
    return speaker === undefined ? [] : [{ startMs: t.startMs, endMs: t.endMs, speaker }];
  });
  const turns: JoinedTurn[] = all.map((t) => {
    const own = clusterOf.get(t.key);
    if (own !== undefined) return { startMs: t.startMs, endMs: t.endMs, speaker: own };
    let speaker = 0;
    let nearest = Infinity;
    // anchors are sorted by start, so on equal gaps the first (earlier) one stays.
    for (const a of anchors) {
      const gap = gapMs(t, a);
      if (gap < nearest) {
        nearest = gap;
        speaker = a.speaker;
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

/** Final speaker label (0-based, ordered by speech, most first) for each input speaker. */
export function labelSpeakers(clusters: Cluster[], speakers: LocalSpeaker[]): number[] {
  const ordered = [...clusters].sort(
    (a, b) => clusterSpeech(b, speakers) - clusterSpeech(a, speakers),
  );
  const labels = new Array<number>(speakers.length).fill(-1);
  ordered.forEach((cluster, label) => {
    for (const i of cluster) labels[i] = label;
  });
  return labels;
}
