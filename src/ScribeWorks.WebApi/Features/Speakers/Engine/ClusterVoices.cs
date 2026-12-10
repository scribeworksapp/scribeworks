namespace ScribeWorks.WebApi.Features.Speakers.Engine;

// Makes one voice for each joined speaker from the window centroids that were joined into it: the speech-weighted mean of the
// centroids, L2-normalised, with the speech summed. A window speaker without a centroid is not in speakerOf and adds nothing.
// Pure.
public static class ClusterVoices
{
    public static IReadOnlyDictionary<int, ClusterVoice> From(
        IReadOnlyList<SpeakerJoin.WindowResult> windows, IReadOnlyDictionary<(int Window, int Local), int> speakerOf)
    {
        var sums = new Dictionary<int, double[]>();
        var speech = new Dictionary<int, int>();
        foreach (var window in windows)
        {
            foreach (var speaker in window.Speakers)
            {
                if (speaker.Centroid is not { Length: > 0 } centroid || !speakerOf.TryGetValue((window.Index, speaker.Local), out var joined))
                {
                    continue;
                }

                if (!sums.TryGetValue(joined, out var sum))
                {
                    sum = new double[centroid.Length];
                    sums[joined] = sum;
                    speech[joined] = 0;
                }

                for (var d = 0; d < sum.Length && d < centroid.Length; d++)
                {
                    sum[d] += centroid[d] * speaker.SpeechMs;
                }

                speech[joined] += speaker.SpeechMs;
            }
        }

        var voices = new Dictionary<int, ClusterVoice>();
        foreach (var (joined, sum) in sums)
        {
            var norm = Math.Sqrt(sum.Sum(x => x * x));
            if (norm == 0)
            {
                continue;
            }

            voices[joined] = new ClusterVoice(sum.Select(x => (float)(x / norm)).ToArray(), speech[joined]);
        }

        return voices;
    }
}
