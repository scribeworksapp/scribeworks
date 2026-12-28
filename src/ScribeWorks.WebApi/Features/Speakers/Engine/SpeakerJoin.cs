namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// Joins window-local speakers into recording-wide speakers (D21, D24, D39, D40). A port of the phone's speakerJoin.ts; both read
// src/contracts/speakers/join-golden.json. Each window's speakers have a centroid; average-linkage agglomerative clustering on
// cosine joins the centroids across windows, a joined cluster with too little speech folds into its nearest neighbour, then a
// People count cuts what is left. A speaker with no centroid is not clustered: each of its turns takes the speaker of the
// nearest turn in time. Pure.
public static class SpeakerJoin
{
    public record WindowTurn(int StartMs, int EndMs, int Local);

    // Centroid is null when the speaker had no turn long enough to embed.
    public record WindowSpeaker(int Local, double[]? Centroid, int SpeechMs);

    public record WindowResult(int Index, IReadOnlyList<WindowTurn> Turns, IReadOnlyList<WindowSpeaker> Speakers);

    // Two clusters with voices from one window that both spoke ApartSeconds or more in it join only at ApartThreshold or more.
    public record JoinOptions(
        double Threshold, int? NumClusters, double MinShare, double MinSeconds, double ApartSeconds, double ApartThreshold)
    {
        public static JoinOptions Default(int? numClusters) =>
            new(SpeakerTuning.JOIN_THRESHOLD, numClusters, SpeakerTuning.FOLD_MIN_SHARE, SpeakerTuning.FOLD_MIN_SECONDS,
                SpeakerTuning.APART_SECONDS, SpeakerTuning.APART_THRESHOLD);
    }

    public record JoinedTurn(int StartMs, int EndMs, int Speaker);

    // SpeakerOf maps each window speaker with a centroid to its joined speaker, numbered as in Turns.
    public record JoinResult(IReadOnlyList<JoinedTurn> Turns, int Count, IReadOnlyDictionary<(int Window, int Local), int> SpeakerOf);

    // A window speaker that has a centroid. SpeechSeconds is the seconds of speech in the window.
    private sealed record Local(int Window, int Speaker, double[] Centroid, double SpeechSeconds);

    private sealed record Anchor(int StartMs, int EndMs, int Speaker);

    public static JoinResult Join(IReadOnlyList<WindowResult> windows, JoinOptions options)
    {
        var ordered = windows.OrderBy(window => window.Index).ToList();
        var locals = ordered
            .SelectMany(window => window.Speakers
                .Where(speaker => speaker.Centroid != null)
                .Select(speaker => new Local(window.Index, speaker.Local, speaker.Centroid!, speaker.SpeechMs / 1000.0)))
            .ToList();

        var joined = Cluster(locals, options.Threshold, 0, (options.ApartSeconds, options.ApartThreshold));
        var folded = Fold(joined, locals, options.MinShare, options.MinSeconds);
        var clusters = Cut(folded, locals, options.NumClusters ?? 0);

        var clusterOf = new Dictionary<(int, int), int>();
        for (var k = 0; k < clusters.Count; k++)
        {
            foreach (var i in clusters[k])
            {
                clusterOf[(locals[i].Window, locals[i].Speaker)] = k;
            }
        }

        var all = ordered
            .SelectMany(window => window.Turns.Select(turn => (turn.StartMs, turn.EndMs, Key: (window.Index, turn.Local))))
            .OrderBy(turn => turn.StartMs)
            .ThenBy(turn => turn.EndMs)
            .ToList();
        var anchors = all
            .Where(turn => clusterOf.ContainsKey(turn.Key))
            .Select(turn => new Anchor(turn.StartMs, turn.EndMs, clusterOf[turn.Key]))
            .ToList();
        var turns = all.Select(turn =>
        {
            if (clusterOf.TryGetValue(turn.Key, out var own))
            {
                return new JoinedTurn(turn.StartMs, turn.EndMs, own);
            }

            var speaker = 0;
            var nearest = long.MaxValue;
            // anchors are sorted by start, so on equal gaps the first (earlier) one stays.
            foreach (var anchor in anchors)
            {
                var gap = Gap(turn.StartMs, turn.EndMs, anchor);
                if (gap < nearest)
                {
                    nearest = gap;
                    speaker = anchor.Speaker;
                }
            }

            return new JoinedTurn(turn.StartMs, turn.EndMs, speaker);
        }).ToList();

        var numbers = Number(clusters.Count > 0 ? clusters.Count : 1, turns);
        return new JoinResult(
            turns.Select(turn => turn with { Speaker = numbers[turn.Speaker] }).ToList(),
            turns.Select(turn => turn.Speaker).Distinct().Count(),
            clusterOf.ToDictionary(pair => pair.Key, pair => numbers[pair.Value]));
    }

    // 1-based speaker numbers in the order of each speaker's first turn (the SpeakerResults rule). The result is the number of
    // each cluster by index. A cluster with no turn is numbered after the others.
    public static IReadOnlyList<int> Number(int clusterCount, IReadOnlyList<JoinedTurn> turns)
    {
        var numbers = new int[clusterCount];
        var next = 1;
        var ordered = turns.OrderBy(t => t.StartMs).ThenBy(t => t.EndMs).Select(t => t.Speaker).ToArray();
        foreach (var speaker in ordered)
        {
            if (numbers[speaker] == 0)
            {
                numbers[speaker] = next++;
            }
        }

        for (var k = 0; k < numbers.Length; k++)
        {
            if (numbers[k] == 0)
            {
                numbers[k] = next++;
            }
        }

        return numbers;
    }

    // Folds every cluster with less than minShare of all speech or less than minSeconds into the kept cluster whose centroid is
    // nearest. If every cluster is tiny, the one with the most speech is kept. Each cluster is the indices of its members.
    private static List<List<int>> Fold(List<List<int>> clusters, List<Local> locals, double minShare, double minSeconds)
    {
        if (clusters.Count <= 1)
        {
            return clusters;
        }

        var speech = clusters.Select(cluster => cluster.Sum(i => locals[i].SpeechSeconds)).ToList();
        var total = speech.Sum();
        var tiny = speech.Select(s => s < minSeconds || (total > 0 && s / total < minShare)).ToArray();
        if (tiny.All(t => t))
        {
            tiny[speech.IndexOf(speech.Max())] = false;
        }

        var keptIndexes = Enumerable.Range(0, clusters.Count).Where(k => !tiny[k]).ToList();
        var kept = keptIndexes.Select(k => new List<int>(clusters[k])).ToList();
        var keptCentroids = keptIndexes.Select(k => CentroidOf(clusters[k], locals)).ToList();
        for (var k = 0; k < clusters.Count; k++)
        {
            if (!tiny[k])
            {
                continue;
            }

            var centroid = CentroidOf(clusters[k], locals);
            var nearest = 0;
            var best = double.NegativeInfinity;
            for (var m = 0; m < keptCentroids.Count; m++)
            {
                var similarity = Cosine(centroid, keptCentroids[m]);
                if (similarity > best)
                {
                    best = similarity;
                    nearest = m;
                }
            }

            kept[nearest].AddRange(clusters[k]);
        }

        return kept;
    }

    // Cuts clusters to count by average linkage on the clusters' centroids. Fewer than count clusters stay: a cut never splits.
    private static List<List<int>> Cut(List<List<int>> clusters, List<Local> locals, int count)
    {
        if (count <= 0 || clusters.Count <= count)
        {
            return clusters;
        }

        var items = clusters.Select((cluster, k) => new Local(0, k, CentroidOf(cluster, locals), 0)).ToList();
        return Cluster(items, 0, count).Select(group => group.SelectMany(k => clusters[k]).ToList()).ToList();
    }

    // True when some voice of a and some voice of b are from the same window and both spoke seconds or more in it.
    private static bool HeldApart(List<int> a, List<int> b, List<Local> speakers, double seconds) =>
        a.Any(i => speakers[i].SpeechSeconds >= seconds
            && b.Any(j => speakers[j].Window == speakers[i].Window && speakers[j].SpeechSeconds >= seconds));

    // Average-linkage (UPGMA) agglomerative clustering on cosine similarity, by threshold (target 0) or down to target clusters.
    // By threshold, a pair that is held apart is passed over and the next closest pair that may join still does. No apart: no
    // such rule.
    private static List<List<int>> Cluster(
        List<Local> speakers, double threshold, int target, (double Seconds, double Threshold)? apart = null)
    {
        var clusters = Enumerable.Range(0, speakers.Count).Select(i => new List<int> { i }).ToList();
        var sim = speakers.Select(a => speakers.Select(b => Cosine(a.Centroid, b.Centroid)).ToList()).ToList();

        while (clusters.Count > 1)
        {
            if (target > 0 && clusters.Count <= target)
            {
                break;
            }

            var bestI = -1;
            var bestJ = -1;
            var best = double.NegativeInfinity;
            for (var i = 0; i < clusters.Count; i++)
            {
                for (var j = i + 1; j < clusters.Count; j++)
                {
                    if (sim[i][j] > best)
                    {
                        if (target == 0)
                        {
                            if (sim[i][j] < threshold)
                            {
                                continue;
                            }

                            if (apart is { } rule && sim[i][j] < rule.Threshold
                                && HeldApart(clusters[i], clusters[j], speakers, rule.Seconds))
                            {
                                continue;
                            }
                        }

                        best = sim[i][j];
                        bestI = i;
                        bestJ = j;
                    }
                }
            }

            // No pair is left that may join.
            if (bestI < 0)
            {
                break;
            }

            var a = clusters[bestI];
            var b = clusters[bestJ];
            var merged = a.Concat(b).ToList();
            // Lance-Williams update for average linkage.
            var row = Enumerable.Range(0, clusters.Count)
                .Select(k => (sim[bestI][k] * a.Count + sim[bestJ][k] * b.Count) / merged.Count)
                .ToList();
            var keep = Enumerable.Range(0, clusters.Count).Where(k => k != bestI && k != bestJ).ToList();
            var next = keep.Select(k => keep.Select(l => sim[k][l]).Append(row[k]).ToList()).ToList();
            next.Add(keep.Select(k => row[k]).Append(1.0).ToList());
            sim = next;
            clusters = keep.Select(k => clusters[k]).Append(merged).ToList();
        }

        return clusters;
    }

    // Normalised mean of the members' centroids.
    private static double[] CentroidOf(List<int> cluster, List<Local> locals)
    {
        var dim = locals[cluster[0]].Centroid.Length;
        var sum = new double[dim];
        foreach (var i in cluster)
        {
            var centroid = locals[i].Centroid;
            for (var d = 0; d < dim; d++)
            {
                sum[d] += centroid[d];
            }
        }

        var norm = Math.Sqrt(sum.Sum(x => x * x));
        if (norm == 0)
        {
            norm = 1;
        }

        return sum.Select(x => x / norm).ToArray();
    }

    private static double Cosine(double[] a, double[] b)
    {
        double dot = 0;
        double na = 0;
        double nb = 0;
        for (var i = 0; i < a.Length; i++)
        {
            var x = a[i];
            var y = i < b.Length ? b[i] : 0;
            dot += x * y;
            na += x * x;
            nb += y * y;
        }

        return na == 0 || nb == 0 ? 0 : dot / Math.Sqrt(na * nb);
    }

    // Ms between two turns; 0 when they touch or overlap.
    private static long Gap(int startMs, int endMs, Anchor other) =>
        Math.Max(0, Math.Max(startMs - other.EndMs, other.StartMs - endMs));
}
