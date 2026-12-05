using System.ComponentModel.DataAnnotations;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>POST /api/recordings (C1). SourceKind is "mic", "file" or "plaud"; R1 maps it to the enum.</summary>
public record CreateRecordingRequest(
    [property: Required, AllowedValues("mic", "file", "plaud")] string SourceKind,
    [property: Required, StringLength(200, MinimumLength = 1)] string SourceName,
    [property: Required, StringLength(200, MinimumLength = 1)] string ExternalId,
    [property: Required, StringLength(200, MinimumLength = 1)] string Title,
    DateTimeOffset RecordedAt,
    [property: Range(1, long.MaxValue)] long DurationMs,
    string? PhoneName,
    string? Language,
    string? Engine,
    [property: Required, MaxLength(20_000)] IReadOnlyList<SegmentInput> Segments);
