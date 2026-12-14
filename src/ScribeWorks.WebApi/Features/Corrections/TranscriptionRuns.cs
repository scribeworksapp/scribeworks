using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

[RegisterPerRequest(For = typeof(ITranscriptionRuns))]
public sealed class TranscriptionRuns(AppDbContext db, TimeProvider clock) : ITranscriptionRuns
{
    public async Task<TranscriptionRun> RecordAsync(Recording recording, TranscriptionDetailsInput? details, TranscriptionRunSource source)
    {
        // The newest run is the one with the latest CreatedAt, so a run is never stamped at or before an earlier run of the same
        // recording, even when the clock has not moved (a fake clock in tests, or two runs inside one tick).
        var now = clock.GetUtcNow();
        var last = (await LatestAsync(recording.Id))?.CreatedAt;
        if (last is { } earlier && now <= earlier)
        {
            now = earlier.AddTicks(1);
        }

        var run = new TranscriptionRun
        {
            Id = Guid.NewGuid(),
            RecordingId = recording.Id,
            CreatedAt = now,
            Source = source,
            Engine = recording.Engine,
            PhoneName = recording.PhoneName,
            ModelFileVersion = details?.ModelFileVersion,
            AppVersion = details?.AppVersion,
            OsVersion = details?.OsVersion,
            FinishedAt = details?.FinishedAt,
            TranscribingMs = details?.TranscribingMs,
            HeatPauses = details?.HeatPauses,
            BatteryPauses = details?.BatteryPauses,
            VocabularyHints = details?.VocabularyHints,
        };
        db.TranscriptionRuns.Add(run);
        return run;
    }

    public Task<TranscriptionRun?> LatestAsync(Guid recordingId)
        => db.TranscriptionRuns.AsNoTracking().Where(r => r.RecordingId == recordingId).OrderByDescending(r => r.CreatedAt).FirstOrDefaultAsync();
}
