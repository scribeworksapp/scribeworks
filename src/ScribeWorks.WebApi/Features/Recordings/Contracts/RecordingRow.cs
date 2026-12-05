using ScribeWorks.WebApi.Features.Summaries.Contracts;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>One row of the recordings list (C2).</summary>
public record RecordingRow(
    Guid Id,
    string Title,
    string SourceKind,
    string SourceLabel,
    string RecordedLabel,
    string LengthLabel,
    int Words,
    string? PhoneName,
    bool HasAudio,
    SummaryRowView Summary);
