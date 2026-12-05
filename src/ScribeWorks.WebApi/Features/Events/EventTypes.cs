namespace ScribeWorks.WebApi.Features.Events;

// The event types a recording raises (contract H0), in the order the webhook settings list them.
public static class EventTypes
{
    public const string RECORDING_UPLOADED = "recording.uploaded";
    public const string TRANSCRIPT_READY = "transcript.ready";
    public const string CLEANUP_READY = "cleanup.ready";
    public const string SUMMARY_READY = "summary.ready";
    public const string SPEAKERS_NAMED = "speakers.named";
    public const string RECORDING_DELETED = "recording.deleted";

    public static readonly IReadOnlyList<string> All =
        [RECORDING_UPLOADED, TRANSCRIPT_READY, CLEANUP_READY, SUMMARY_READY, SPEAKERS_NAMED, RECORDING_DELETED];
}
