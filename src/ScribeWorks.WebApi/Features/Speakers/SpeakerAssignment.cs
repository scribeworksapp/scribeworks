using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Features.Speakers;

// Which voice (cluster) each line belongs to, from time overlap alone.
public static class SpeakerAssignment
{
    // One cluster per line, in the order of the lines: the cluster with the most overlap in time. A line nobody overlaps gets
    // null. When two clusters overlap by the same amount, the one whose overlapping turn starts first wins.
    public static IReadOnlyList<int?> Assign(IReadOnlyList<(long StartMs, long EndMs)> lines, IReadOnlyList<SpeakerTurn> turns)
    {
        var ordered = turns.OrderBy(t => t.StartMs).ThenBy(t => t.EndMs).ToList();
        return lines.Select(line => ClusterOf(line, ordered)).ToList();
    }

    public static long Overlap(long startA, long endA, long startB, long endB) => Math.Max(0, Math.Min(endA, endB) - Math.Max(startA, startB));

    private static int? ClusterOf((long StartMs, long EndMs) line, List<SpeakerTurn> orderedTurns)
    {
        var overlaps = new Dictionary<int, long>();
        var firstSeen = new List<int>();
        foreach (var turn in orderedTurns)
        {
            var overlap = Overlap(line.StartMs, line.EndMs, turn.StartMs, turn.EndMs);
            if (overlap == 0)
            {
                continue;
            }

            if (!overlaps.TryAdd(turn.Cluster, overlap))
            {
                overlaps[turn.Cluster] += overlap;
            }
            else
            {
                firstSeen.Add(turn.Cluster);
            }
        }

        // OrderByDescending is stable, so equal overlaps keep their first-seen (earlier turn) order.
        return firstSeen.Count == 0 ? null : firstSeen.OrderByDescending(c => overlaps[c]).First();
    }
}
