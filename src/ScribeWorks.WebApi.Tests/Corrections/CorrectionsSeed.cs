using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Tests.Corrections;

// Arranges what a correction leaves behind, straight in the database, so a test of one seam does not need the correction endpoint.
// It never computes a match itself: the lines are exactly what the caller passes.
public static class CorrectionsSeed
{
    // Sets the raw line at row.SegmentIndex to newRawLine and, when newCleanLine is given, the clean line too, then inserts the row.
    // cleanCharStart, when given, sets where the clean span starts in the clean line (C1, D42).
    // A row without a recording, owner or transcription run gets the recording's own, and the newest run.
    public static async Task<TranscriptCorrection> AddAsync(IServiceProvider services, Guid recordingId, TranscriptCorrection row, string newRawLine, string? newCleanLine = null, int? cleanCharStart = null)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var clock = scope.ServiceProvider.GetRequiredService<TimeProvider>();
        var recording = await db.Recordings.AsNoTracking().SingleAsync(r => r.Id == recordingId);
        (await db.RecordingSegments.SingleAsync(s => s.RecordingId == recordingId && s.Index == row.SegmentIndex)).Text = newRawLine;
        if (newCleanLine is not null)
        {
            (await db.CleanSegments.SingleAsync(s => s.RecordingId == recordingId && s.Index == row.SegmentIndex)).Text = newCleanLine;
        }

        row.RecordingId = recordingId;
        if (cleanCharStart is not null)
        {
            row.CleanCharStart = cleanCharStart;
        }

        if (row.Id == Guid.Empty)
        {
            row.Id = Guid.NewGuid();
        }

        if (row.UserId == Guid.Empty)
        {
            row.UserId = recording.UserId;
        }

        if (row.TranscriptionRunId == Guid.Empty)
        {
            row.TranscriptionRunId = await db.TranscriptionRuns.AsNoTracking().Where(r => r.RecordingId == recordingId).OrderByDescending(r => r.CreatedAt).Select(r => r.Id).FirstAsync();
        }

        if (row.At == default)
        {
            row.At = clock.GetUtcNow();
        }

        db.TranscriptCorrections.Add(row);
        await db.SaveChangesAsync();
        return row;
    }

    // Joins the person to Help improve transcription as of now.
    public static async Task JoinAsync(IServiceProvider services, string email)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.Users.SingleAsync(u => u.Email == email)).ImproveTranscriptionSince = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow();
        await db.SaveChangesAsync();
    }
}
