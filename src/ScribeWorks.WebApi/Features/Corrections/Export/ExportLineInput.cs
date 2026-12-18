using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Features.Corrections.Export;

// Everything the rule reads about one line. Raw is null when the line has no current line (it was removed). Rows are all the rows of the
// recording, because a restored row's target can be on another line of an older run. Language is the line's own, RecordingLanguage the recording's.
public record ExportLineInput(
    int Index,
    string? Raw,
    long StartMs,
    long EndMs,
    string? Clean,
    string? Language,
    string? RecordingLanguage,
    IReadOnlyList<TranscriptCorrection> Rows,
    Guid RunId,
    DateTimeOffset Cutoff);
