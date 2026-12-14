using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Tests.Corrections;

// Database arrangements the save and undo tests share, so they do not each repeat the clean text and the reads.
public static class CorrectionsArrange
{
    // A finished clean-up for the recording: one clean line per raw line, equal to the raw text unless `cleanLines` says otherwise.
    public static async Task CleanedAsync(IServiceProvider services, Guid recordingId, IReadOnlyDictionary<int, string>? cleanLines = null, IReadOnlyList<CleanSegmentFix>? fixes = null, CleanTranscriptState state = CleanTranscriptState.Ready)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.CleanTranscripts.RemoveRange(await db.CleanTranscripts.Where(t => t.RecordingId == recordingId).ToListAsync());
        db.CleanSegments.RemoveRange(await db.CleanSegments.Where(c => c.RecordingId == recordingId).ToListAsync());
        await db.SaveChangesAsync();
        db.CleanTranscripts.Add(new CleanTranscript
        {
            RecordingId = recordingId, State = state, Mode = CleanupMode.Light, RequestedMode = CleanupMode.Light, ModelName = "clean-model", VocabularyFixes = fixes?.Count ?? 0,
            QueuedAt = new DateTimeOffset(2026, 12, 5, 8, 0, 0, TimeSpan.Zero),
        });
        foreach (var line in await db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == recordingId).ToListAsync())
        {
            var text = cleanLines != null && cleanLines.TryGetValue(line.Index, out var clean) ? clean : line.Text;
            db.CleanSegments.Add(new CleanSegment { RecordingId = recordingId, Index = line.Index, Text = text, Fixes = line.Index == 0 && fixes != null ? fixes : [] });
        }

        await db.SaveChangesAsync();
    }

    public static async Task SetRawAsync(IServiceProvider services, Guid recordingId, int index, string text)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.RecordingSegments.SingleAsync(s => s.RecordingId == recordingId && s.Index == index)).Text = text;
        await db.SaveChangesAsync();
    }

    public static async Task<T> ReadAsync<T>(IServiceProvider services, Func<AppDbContext, Task<T>> read)
    {
        using var scope = services.CreateScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    public static Task<List<TranscriptCorrection>> RowsAsync(IServiceProvider services, Guid recordingId)
        => ReadAsync(services, db => db.TranscriptCorrections.AsNoTracking().Where(c => c.RecordingId == recordingId).OrderBy(c => c.At).ToListAsync());

    public static Task<string> RawAsync(IServiceProvider services, Guid recordingId, int index)
        => ReadAsync(services, db => db.RecordingSegments.AsNoTracking().Where(s => s.RecordingId == recordingId && s.Index == index).Select(s => s.Text).SingleAsync());

    public static Task<string?> CleanAsync(IServiceProvider services, Guid recordingId, int index)
        => ReadAsync(services, db => db.CleanSegments.AsNoTracking().Where(s => s.RecordingId == recordingId && s.Index == index).Select(s => s.Text).SingleOrDefaultAsync());
}
