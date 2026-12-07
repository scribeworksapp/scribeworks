using System.Globalization;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Contracts;

namespace ScribeWorks.WebApi.Features.Ai.Catalog;

// The recordings an admin can run Test on: their own 10 most recent that have a transcript, as "Title · 12:40".
public static class SampleRecordings
{
    public const int COUNT = 10;

    public static async Task<IReadOnlyList<SampleRecordingView>> ListAsync(AppDbContext db, Guid userId)
    {
        var rows = await db.Recordings.AsNoTracking()
            .Where(r => r.UserId == userId && r.DeletedAt == null && db.RecordingSegments.Any(s => s.RecordingId == r.Id))
            .OrderByDescending(r => r.RecordedAt)
            .Take(COUNT)
            .Select(r => new { r.Id, r.Title, r.DurationMs })
            .ToListAsync();
        return [.. rows.Select(r => new SampleRecordingView(r.Id, $"{r.Title} · {Length(r.DurationMs)}"))];
    }

    // "12:40", or "1:02:03" from an hour up.
    public static string Length(long durationMs)
    {
        var time = TimeSpan.FromMilliseconds(durationMs);
        return time.TotalHours >= 1
            ? string.Create(CultureInfo.InvariantCulture, $"{(int)time.TotalHours}:{time.Minutes:00}:{time.Seconds:00}")
            : string.Create(CultureInfo.InvariantCulture, $"{(int)time.TotalMinutes}:{time.Seconds:00}");
    }
}
