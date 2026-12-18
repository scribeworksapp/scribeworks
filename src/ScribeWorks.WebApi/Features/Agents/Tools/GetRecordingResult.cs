namespace ScribeWorks.WebApi.Features.Agents.Tools;

// get_recording (C4). Pages is how many 15-minute pages get_transcript returns for the recording. Speakers are the effective ones, in number order.
public sealed record GetRecordingResult(
    Guid Id,
    string Title,
    DateTimeOffset RecordedAt,
    string RecordedLabel,
    long DurationMs,
    string DurationLabel,
    string Source,
    string SourceLabel,
    int Words,
    string? Language,
    string? TranscribedLabel,
    string UploadedLabel,
    IReadOnlyList<string> Tags,
    string Url,
    int Pages,
    IReadOnlyList<ToolSpeaker> Speakers);
