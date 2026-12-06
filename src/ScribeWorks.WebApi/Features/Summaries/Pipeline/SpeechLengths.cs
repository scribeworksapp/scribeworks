using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;

namespace ScribeWorks.WebApi.Features.Summaries.Pipeline;

// The speech length of stored recordings, by SpeechLength. Recording.Words counts words between spaces, which is right for
// English and far too low for Thai, so it is never the test of "long enough". It is a fast path only: it counts every
// space-separated chunk, so a recording at or over the minimum by that count is long enough, and only the shorter ones have their
// segments read and measured. The stored column and its meaning are untouched.
public static class SpeechLengths
{
    public static async Task<Dictionary<Guid, int>> ForAsync(AppDbContext db, IReadOnlyCollection<Guid> recordingIds)
    {
        var stored = await db.Recordings.AsNoTracking()
            .Where(r => recordingIds.Contains(r.Id))
            .ToDictionaryAsync(r => r.Id, r => r.Words);
        var lengths = stored.Where(p => p.Value >= SpeechLength.MIN_WORDS).ToDictionary(p => p.Key, p => p.Value);
        var shortOnes = stored.Keys.Where(id => !lengths.ContainsKey(id)).ToList();
        if (shortOnes.Count == 0)
        {
            return lengths;
        }
        var segments = await db.RecordingSegments.AsNoTracking()
            .Where(s => shortOnes.Contains(s.RecordingId))
            .Select(s => new { s.RecordingId, s.Text })
            .ToListAsync();
        var texts = segments.ToLookup(s => s.RecordingId, s => s.Text);
        foreach (var id in shortOnes)
        {
            lengths[id] = SpeechLength.Words(texts[id]);
        }
        return lengths;
    }
}
