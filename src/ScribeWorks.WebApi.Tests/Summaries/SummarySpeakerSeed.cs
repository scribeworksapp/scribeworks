using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.Summaries;

// Gives a recording speakers (by number and name) and labels the listed segments as theirs, with identification Done.
// Returns the speakers' ids by number.
public static class SummarySpeakerSeed
{
    public static async Task<IReadOnlyDictionary<int, Guid>> AddAsync(
        IServiceProvider services,
        TimeProvider clock,
        Guid recordingId,
        params (int Number, string? Name, int[] SegmentIndexes)[] speakers)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var recording = await db.Recordings.SingleAsync(r => r.Id == recordingId);
        var segments = await db.RecordingSegments.Where(s => s.RecordingId == recordingId).ToListAsync();
        var ids = new Dictionary<int, Guid>();
        foreach (var (number, name, indexes) in speakers)
        {
            var speaker = new Speaker { Id = Guid.NewGuid(), RecordingId = recordingId, Number = number, Name = name, CreatedAt = clock.GetUtcNow() };
            db.Speakers.Add(speaker);
            ids[number] = speaker.Id;
            foreach (var segment in segments.Where(s => indexes.Contains(s.Index)))
            {
                segment.MachineSpeakerId = speaker.Id;
            }
        }

        recording.SpeakersState = SpeakersState.Done;
        await db.SaveChangesAsync();
        return ids;
    }

    public static async Task MergeAsync(IServiceProvider services, Guid fromId, Guid intoId)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.Speakers.SingleAsync(s => s.Id == fromId)).MergedIntoId = intoId;
        await db.SaveChangesAsync();
    }

    public static async Task RemoveAsync(IServiceProvider services, DateTimeOffset clockNow, Guid id)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.Speakers.SingleAsync(s => s.Id == id)).RemovedAt = clockNow;
        await db.SaveChangesAsync();
    }
}
