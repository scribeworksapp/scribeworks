using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Features.Speakers;

// Writes what a finished run found.
public interface ISpeakerResults
{
    // Writes the speakers and machine labels for a finished run. It doesn't touch the run's state.
    // segmentClusters, when given, is each line's cluster by line Index (null for no speaker) and is used instead of the
    // overlap assignment. Returns each used cluster's speaker Number (the one people see), so a caller can store turns by it.
    Task<IReadOnlyDictionary<int, int>> ApplyAsync(Guid recordingId, IReadOnlyList<SpeakerTurn> turns, bool keepFixes, IReadOnlyList<int?>? segmentClusters = null);
}

// Turns a run's turns into Speaker rows and each line's MachineSpeakerId, in one save. Keeping fixes carries names, merges and
// hand moves over by time overlap; starting over removes the old speakers and clears hand moves. Rows are never deleted.
[RegisterPerRequest(For = typeof(ISpeakerResults))]
public class SpeakerResults(AppDbContext db, TimeProvider clock) : ISpeakerResults
{
    public async Task<IReadOnlyDictionary<int, int>> ApplyAsync(Guid recordingId, IReadOnlyList<SpeakerTurn> turns, bool keepFixes, IReadOnlyList<int?>? segmentClusters = null)
    {
        var segments = await db.RecordingSegments.Where(s => s.RecordingId == recordingId).OrderBy(s => s.StartMs).ThenBy(s => s.Index).ToListAsync();
        var speakers = await db.Speakers.Where(s => s.RecordingId == recordingId).ToListAsync();
        var now = clock.GetUtcNow();

        var clusters = segmentClusters is null
            ? SpeakerAssignment.Assign(segments.Select(s => (s.StartMs, s.EndMs)).ToList(), turns)
            : segments.Select(s => segmentClusters[s.Index]).ToList();
        var used = clusters.Where(c => c != null).Select(c => c!.Value).ToHashSet();
        var usedTurns = turns.Where(t => used.Contains(t.Cluster)).ToList();

        var alive = speakers.Where(s => s.RemovedAt == null).ToList();
        var reuse = keepFixes ? Reuse(alive, segments, usedTurns) : new Dictionary<int, Guid>();

        var byCluster = new Dictionary<int, Speaker>();
        var nextNumber = SpeakerNumbers.Next(speakers);
        foreach (var cluster in usedTurns.OrderBy(t => t.StartMs).ThenBy(t => t.EndMs).Select(t => t.Cluster).Distinct())
        {
            if (reuse.TryGetValue(cluster, out var oldId))
            {
                byCluster[cluster] = alive.Single(s => s.Id == oldId);
                continue;
            }

            var created = new Speaker { Id = Guid.NewGuid(), RecordingId = recordingId, Number = nextNumber++, CreatedAt = now };
            db.Speakers.Add(created);
            byCluster[cluster] = created;
        }

        if (keepFixes)
        {
            RemoveUnmatched(alive, segments, reuse.Values, now);
        }
        else
        {
            foreach (var speaker in alive)
            {
                speaker.RemovedAt = now;
            }
        }

        for (var i = 0; i < segments.Count; i++)
        {
            segments[i].MachineSpeakerId = clusters[i] is { } cluster ? byCluster[cluster].Id : null;
            if (!keepFixes)
            {
                segments[i].HandSpeakerId = null;
            }
        }

        await db.SaveChangesAsync();
        return byCluster.ToDictionary(p => p.Key, p => p.Value.Number);
    }

    // Called before the lines are relabelled: an old speaker's talk is where the previous run put it.
    private static Dictionary<int, Guid> Reuse(List<Speaker> alive, List<RecordingSegment> segments, IReadOnlyList<SpeakerTurn> usedTurns)
    {
        var oldTalk = alive.ToDictionary(
            speaker => speaker.Id,
            speaker => (IReadOnlyList<(long StartMs, long EndMs)>)segments.Where(s => s.MachineSpeakerId == speaker.Id).Select(s => (s.StartMs, s.EndMs)).ToList());
        return SpeakerCarryOver.Match(oldTalk, usedTurns).ToDictionary(p => p.Key, p => p.Value);
    }

    private static void RemoveUnmatched(List<Speaker> alive, List<RecordingSegment> segments, IEnumerable<Guid> matched, DateTimeOffset now)
    {
        var byHand = segments.Where(s => s.HandSpeakerId != null).Select(s => s.HandSpeakerId!.Value).ToHashSet();
        var byMerge = alive.Where(s => s.MergedIntoId != null).Select(s => s.MergedIntoId!.Value).ToHashSet();
        var gone = SpeakerCarryOver.Unmatched(alive.Select(s => s.Id), matched, byHand, byMerge);
        foreach (var speaker in alive.Where(s => gone.Contains(s.Id)))
        {
            speaker.RemovedAt = now;
        }
    }
}
