using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// Keeps the vocabulary counts of a clean-up in step when a correction drops or brings back vocabulary fixes on a line, as the split does.
internal static class CorrectionSave
{
    // The fixes of `before` that are not in `after`, matched by term and words because a kept fix may have moved.
    public static IReadOnlyList<CleanSegmentFix> Dropped(IReadOnlyList<CleanSegmentFix> before, IReadOnlyList<CleanSegmentFix> after)
    {
        var remaining = after.ToList();
        var dropped = new List<CleanSegmentFix>();
        foreach (var fix in before)
        {
            var at = remaining.FindIndex(k => k.TermId == fix.TermId && k.HeardAs == fix.HeardAs && k.WriteAs == fix.WriteAs);
            if (at >= 0)
            {
                remaining.RemoveAt(at);
            }
            else
            {
                dropped.Add(fix);
            }
        }

        return dropped;
    }

    public static async Task DropFromCountsAsync(AppDbContext db, Guid recordingId, CleanTranscript? transcript, IReadOnlyList<CleanSegmentFix> dropped)
    {
        if (transcript != null)
        {
            transcript.VocabularyFixes = Math.Max(0, transcript.VocabularyFixes - dropped.Count);
        }

        foreach (var group in dropped.GroupBy(f => f.TermId))
        {
            var application = await db.VocabularyApplications.SingleOrDefaultAsync(a => a.RecordingId == recordingId && a.TermId == group.Key);
            if (application == null)
            {
                continue;
            }

            application.Count -= group.Count();
            if (application.Count <= 0)
            {
                db.VocabularyApplications.Remove(application);
            }
        }
    }

    public static async Task AddToCountsAsync(AppDbContext db, Guid recordingId, CleanTranscript? transcript, IReadOnlyList<CleanSegmentFix> added, DateTimeOffset now)
    {
        if (transcript != null)
        {
            transcript.VocabularyFixes += added.Count;
        }

        foreach (var group in added.GroupBy(f => f.TermId))
        {
            var application = await db.VocabularyApplications.SingleOrDefaultAsync(a => a.RecordingId == recordingId && a.TermId == group.Key);
            if (application == null)
            {
                db.VocabularyApplications.Add(new VocabularyApplication { RecordingId = recordingId, TermId = group.Key, Count = group.Count(), LastAppliedAt = now });
            }
            else
            {
                application.Count += group.Count();
            }
        }
    }
}
