// Joins window-local speakers into recording-wide speakers (decisions D21, D24). Each window's diarization gives its
// speakers a centroid; average-linkage agglomerative clustering on cosine joins the centroids across windows, then any
// joined cluster with too little speech folds into its nearest neighbour. Pure; the C# port reads the same golden file.
import type { WindowResult } from './Diarizer';
import { FOLD_MIN_SECONDS, FOLD_MIN_SHARE, JOIN_THRESHOLD } from './speakerTuning';

export interface LocalSpeaker {
  /** 0-based window index. */
  window: number;
  /** The window-local cluster index from diarization. */
  speaker: number;
  /** L2-normalised centroid embedding; null when the speaker had no turn long enough to embed. */
  centroid: number[] | null;
  /** Ms this speaker's turns overlap each other speaker of the same window (keyed by local speaker). Folds a null centroid. */
  shared?: Record<number, number>;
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

/**
 * Average-linkage (UPGMA) agglomerative clustering on cosine similarity. Similarity between two clusters is the mean
 * pairwise similarity of their members (same as 1 - mean cosine distance).
 */
export function joinSpeakers(speakers: LocalSpeaker[], options: JoinOptions = {}): Cluster[] {
  const threshold = options.threshold ?? JOIN_THRESHOLD;
  const target = options.numClusters && options.numClusters > 0 ? options.numClusters : 0;
  // A speaker with no centroid has nothing to cluster on: foldTinyClusters places it.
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
          best = s;
          bestI = i;
          bestJ = j;
        }
      }
    }
    if (target === 0 && best < threshold) break;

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

/** Puts each speaker without a centroid in the cluster it shares the most time with in its window, else the largest. */
function placeUnembedded(clusters: Cluster[], speakers: LocalSpeaker[]): Cluster[] {
  const placed = clusters.map((c) => [...c]);
  const unembedded = speakers.flatMap((s, i) => (s.centroid ? [] : [i]));
  if (unembedded.length === 0) return placed;
  if (placed.length === 0) return [unembedded];
  const speech = placed.map((c) => clusterSpeech(c, speakers));
  const largest = speech.indexOf(Math.max(...speech));
  for (const i of unembedded) {
    const me = speakers[i];
    let target = largest;
    let most = 0;
    placed.forEach((cluster, k) => {
      for (const j of cluster) {
        const other = speakers[j];
        if (!me || !other || other.window !== me.window) continue;
        const ms = me.shared?.[other.speaker] ?? 0;
        if (ms > most) {
          most = ms;
          target = k;
        }
      }
    });
    placed[target]?.push(i);
  }
  return placed;
}

/**
 * Folds every cluster with less than minShare of all speech or less than minSeconds into the kept cluster whose centroid
 * is nearest. If every cluster is tiny, the one with the most speech is kept.
 */
export function foldTinyClusters(
  clusters: Cluster[],
  speakers: LocalSpeaker[],
  options: FoldOptions = {},
): Cluster[] {
  const minShare = options.minShare ?? FOLD_MIN_SHARE;
  const minSeconds = options.minSeconds ?? FOLD_MIN_SECONDS;
  clusters = placeUnembedded(clusters, speakers);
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

function overlapMs(a: { startMs: number; endMs: number }, b: { startMs: number; endMs: number }) {
  return Math.max(0, Math.min(a.endMs, b.endMs) - Math.max(a.startMs, b.startMs));
}

/** Window results to recording-wide turns numbered 1..count by first turn: join, fold, number. */
export function joinWindows(
  windows: WindowResult[],
  options: JoinWindowsOptions,
): { turns: JoinedTurn[]; count: number } {
  const ordered = [...windows].sort((a, b) => a.index - b.index);
  const locals: LocalSpeaker[] = [];
  for (const w of ordered)
    for (const s of w.speakers) {
      const shared: Record<number, number> = {};
      for (const other of w.speakers) {
        if (other.local === s.local) continue;
        let ms = 0;
        for (const a of w.turns.filter((t) => t.local === s.local))
          for (const b of w.turns.filter((t) => t.local === other.local)) ms += overlapMs(a, b);
        shared[other.local] = ms;
      }
      locals.push({
        window: w.index,
        speaker: s.local,
        centroid: s.centroid,
        speechSeconds: s.speechMs / 1000,
        shared,
      });
    }

  const clusters = foldTinyClusters(
    joinSpeakers(locals, { threshold: options.threshold, numClusters: options.numClusters ?? 0 }),
    locals,
    { minShare: options.minShare, minSeconds: options.minSeconds },
  );
  const clusterOf = new Map<string, number>();
  clusters.forEach((cluster, k) => {
    for (const i of cluster) {
      const l = locals[i];
      if (l) clusterOf.set(`${l.window}:${l.speaker}`, k);
    }
  });

  const turns = ordered
    .flatMap((w) => w.turns.map((t) => ({ w, t })))
    .map(({ w, t }) => ({
      startMs: t.startMs,
      endMs: t.endMs,
      speaker: clusterOf.get(`${w.index}:${t.local}`) ?? 0,
    }))
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const numbers = numberSpeakers(clusters, turns);
  return {
    turns: turns.map((t) => ({ ...t, speaker: numbers[t.speaker] ?? 0 })),
    count: new Set(turns.map((t) => t.speaker)).size,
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
