using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>
/// The server transcription of a recording (K5). State is "none" for every recording the phone transcribed. WhereLabel reads "Transcribed on the server · model"
/// once done, ModelNote explains a substituted model, and CanRetry is true only for the owner of a failed recording.
/// </summary>
public record TranscriptionStatusView(
    [param: PhoneValues("none", "waiting_audio", "queued", "running", "done", "failed")] string State,
    int? ProgressPct,
    int? QueuePosition,
    string? StatusLabel,
    string? ErrorLabel,
    string? ModelLabel,
    string? WhereLabel,
    string? ModelNote,
    bool CanRetry)
{
    /// <summary>The shape of every recording the phone transcribed.</summary>
    public static TranscriptionStatusView None { get; } = new("none", null, null, null, null, null, null, null, false);
}
