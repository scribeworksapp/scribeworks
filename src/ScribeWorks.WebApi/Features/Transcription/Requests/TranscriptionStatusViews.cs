using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Transcription.Models;

namespace ScribeWorks.WebApi.Features.Transcription.Requests;

[RegisterPerRequest(For = typeof(ITranscriptionStatusViews))]
public class TranscriptionStatusViews(AppDbContext db) : ITranscriptionStatusViews
{
    public const string DEFAULT_FAILURE = "The server could not transcribe this recording.";

    public async Task<TranscriptionStatusView> BuildAsync(Recording recording, bool isOwner)
    {
        var r = recording;
        if (r.TranscribeState == TranscribeState.None)
        {
            return TranscriptionStatusView.None;
        }

        var model = await ModelLabelAsync(r.TranscribeModel);
        var note = r.TranscribeModelNote;
        return r.TranscribeState switch
        {
            TranscribeState.WaitingAudio => new("waiting_audio", null, null, "Waiting for the audio to reach the server", null, model, null, note, false),
            TranscribeState.Queued => await QueuedAsync(r, model, note),
            TranscribeState.Running => new("running", r.TranscribeProgress, null, $"Transcribing on the server · {r.TranscribeProgress}%", null, model, null, note, false),
            TranscribeState.Done => new("done", null, null, null, null, model, model == null ? null : $"Transcribed on the server · {model}", note, false),
            _ => new("failed", null, null, null, string.IsNullOrWhiteSpace(r.TranscribeError) ? DEFAULT_FAILURE : r.TranscribeError, model, null, note, isOwner),
        };
    }

    private async Task<TranscriptionStatusView> QueuedAsync(Recording r, string? model, string? note)
    {
        // One plus the recordings queued before this one, across the server, in the order the runner takes them. Compared in memory:
        // SQLite stores the time as text.
        var mine = r.TranscribeQueuedAt ?? DateTimeOffset.MinValue;
        var queued = await db.Recordings.AsNoTracking()
            .Where(o => o.TranscribeState == TranscribeState.Queued && o.DeletedAt == null && o.AudioBlobKey != null && o.Id != r.Id)
            .Select(o => new { o.Id, o.TranscribeQueuedAt })
            .ToListAsync();
        var ahead = queued.Count(o => (o.TranscribeQueuedAt ?? DateTimeOffset.MinValue) is var theirs
            && (theirs < mine || (theirs == mine && o.Id.CompareTo(r.Id) < 0)));
        var position = ahead + 1;
        return new("queued", null, position, $"Waiting for the server · {Ordinal(position)} in line", null, model, null, note, false);
    }

    private async Task<string?> ModelLabelAsync(string? modelRef)
    {
        if (modelRef == null)
        {
            return null;
        }

        if (SpeechModelRef.TryParse(modelRef, out var parsed) && !parsed.IsCloud && SpeechModelCatalog.Find(parsed.ModelId) is { } local)
        {
            return local.Name;
        }

        var label = await db.SpeechModelOffers.AsNoTracking().Where(o => o.Ref == modelRef).Select(o => o.Label).SingleOrDefaultAsync();
        return label ?? (SpeechModelRef.TryParse(modelRef, out var other) ? other.ModelId : modelRef);
    }

    private static string Ordinal(int n) => (n % 100 is >= 11 and <= 13 ? 0 : n % 10) switch
    {
        1 => $"{n}st",
        2 => $"{n}nd",
        3 => $"{n}rd",
        _ => $"{n}th",
    };
}
