// SCR-861 spike only (never merged): joins window-local speakers into recording-wide speakers (decisions D21, D24).
// Each window's diarization gives its speakers a centroid; average-linkage agglomerative clustering on cosine distance
// joins the centroids across windows, then any joined cluster with too little speech folds into its nearest neighbour.

export interface LocalSpeaker {
  /** 0-based window index. */
  window: number;
  /** The window-local cluster index from diarization. */
  speaker: number;
  /** L2-normalised centroid embedding. */
  centroid: number[];
  /** Seconds of speech in the window. */
  speechSeconds: number;
}

export interface JoinOptions {
  /** Merge while the average cosine similarity of the closest two clusters is at least this (default 0.5). */
  threshold?: number;
  /** Merge down to this many clusters instead (ignores threshold). Blank or <= 0: by threshold. */
  numClusters?: number;
}

export interface FoldOptions {
  /** Fold a cluster with less than this share of all speech (default 0.02). */
  minShare?: number;
  /** Fold a cluster with less than this many seconds of speech (default 10). */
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
  const threshold = options.threshold ?? 0.5;
  const target = options.numClusters && options.numClusters > 0 ? options.numClusters : 0;
  let clusters: Cluster[] = speakers.map((_, i) => [i]);
  // sim[i][j] for live clusters i, j (indices into clusters, which shrinks as clusters merge).
  let sim: number[][] = speakers.map((a) => speakers.map((b) => cosine(a.centroid, b.centroid)));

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
  const dim = speakers[cluster[0] ?? 0]?.centroid.length ?? 0;
  const sum = new Array<number>(dim).fill(0);
  for (const i of cluster) {
    const c = speakers[i]?.centroid ?? [];
    for (let d = 0; d < dim; d += 1) sum[d] = (sum[d] ?? 0) + (c[d] ?? 0);
  }
  const norm = Math.hypot(...sum) || 1;
  return sum.map((x) => x / norm);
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
  const minShare = options.minShare ?? 0.02;
  const minSeconds = options.minSeconds ?? 10;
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
