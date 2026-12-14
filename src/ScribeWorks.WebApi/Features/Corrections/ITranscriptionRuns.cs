using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// The transcription runs of a recording (D31): one row per transcription, never overwritten, so a correction can say which speech
// model made the words.
public interface ITranscriptionRuns
{
    // Adds the run to the caller's context and does not save it: the caller's own save writes it with the recording, so a
    // recording is never stored without its run. Engine and PhoneName are the recording's, so set them first.
    Task<TranscriptionRun> RecordAsync(Recording recording, TranscriptionDetailsInput? details, TranscriptionRunSource source);

    // The newest run of the recording, or null when it has none.
    Task<TranscriptionRun?> LatestAsync(Guid recordingId);
}

[RegisterPerRequest(For = typeof(ITranscriptionRuns))]
public sealed class TranscriptionRuns(AppDbContext db, TimeProvider clock) : ITranscriptionRuns
{
    public Task<TranscriptionRun> RecordAsync(Recording recording, TranscriptionDetailsInput? details, TranscriptionRunSource source)
    {
        var run = new TranscriptionRun
        {
            Id = Guid.NewGuid(),
            RecordingId = recording.Id,
            CreatedAt = clock.GetUtcNow(),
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
        return Task.FromResult(run);
    }

    public Task<TranscriptionRun?> LatestAsync(Guid recordingId)
        => db.TranscriptionRuns.AsNoTracking().Where(r => r.RecordingId == recordingId).OrderByDescending(r => r.CreatedAt).FirstOrDefaultAsync();
}
