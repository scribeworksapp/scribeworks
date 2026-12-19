using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Features.Speakers;

// Keeping fixes across a new run: which old speaker a new cluster is, by time alone. No voice is compared here; voices are for matching the owner's profile and signed colleagues' prints only (D15).
public static class SpeakerCarryOver
{
    // Pairs each new cluster with the old speaker it overlaps most by talk time. The old speaker's talk is the stretches of its
    // machine-labelled lines. Largest overlaps are paired first, so two clusters never take the same old speaker, and a pair
    // needs some overlap. Returns cluster -> old speaker.
    public static IReadOnlyDictionary<int, Guid> Match(
        IReadOnlyDictionary<Guid, IReadOnlyList<(long StartMs, long EndMs)>> oldTalk,
        IReadOnlyList<SpeakerTurn> turns)
    {
        var pairs = new List<(int Cluster, Guid Old, long Overlap)>();
        foreach (var cluster in turns.Select(t => t.Cluster).Distinct())
        {
            var clusterTurns = turns.Where(t => t.Cluster == cluster).ToList();
            foreach (var (oldId, talk) in oldTalk)
            {
                var overlap = talk.Sum(line => clusterTurns.Sum(t => SpeakerAssignment.Overlap(line.StartMs, line.EndMs, t.StartMs, t.EndMs)));
                if (overlap > 0)
                {
                    pairs.Add((cluster, oldId, overlap));
                }
            }
        }

        var matched = new Dictionary<int, Guid>();
        var taken = new HashSet<Guid>();
        foreach (var (cluster, old, _) in pairs.OrderByDescending(p => p.Overlap).ThenBy(p => p.Cluster).ThenBy(p => p.Old))
        {
            if (matched.ContainsKey(cluster) || !taken.Add(old))
            {
                continue;
            }

            matched[cluster] = old;
        }

        return matched;
    }

    // The old speakers to remove: those no new cluster took, unless a hand-moved line or a merge still points at them.
    public static IReadOnlyList<Guid> Unmatched(
        IEnumerable<Guid> oldSpeakers,
        IEnumerable<Guid> matched,
        IReadOnlySet<Guid> pointedAtByHandLines,
        IReadOnlySet<Guid> pointedAtByMerges)
    {
        var kept = matched.ToHashSet();
        return oldSpeakers.Where(id => !kept.Contains(id) && !pointedAtByHandLines.Contains(id) && !pointedAtByMerges.Contains(id)).ToList();
    }
}
