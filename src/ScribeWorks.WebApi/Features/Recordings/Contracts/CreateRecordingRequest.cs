using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>
/// POST /api/recordings (C1). SourceKind is "mic", "file" or "plaud"; R1 maps it to the enum. AudioFollows says a PUT of the
/// audio comes next, so recording.uploaded waits for it; SendToWebhooks is the recording's webhook opt-out (H1). CopiedAt
/// (device to phone) and TranscribedAt are optional and additive; a recording without them shows no Copied/Transcribed row.
/// </summary>
public record CreateRecordingRequest(
    [param: Required, AllowedValues("mic", "file", "plaud")] string SourceKind,
    [param: Required, StringLength(200, MinimumLength = 1)] string SourceName,
    [param: Required, StringLength(200, MinimumLength = 1)] string ExternalId,
    [param: Required, StringLength(200, MinimumLength = 1)] string Title,
    [property: JsonRequired] DateTimeOffset RecordedAt,
    [property: JsonRequired] [param: Range(1, long.MaxValue)] long DurationMs,
    string? PhoneName,
    string? Language,
    string? Engine,
    [param: Required, MaxLength(20_000)] IReadOnlyList<SegmentInput> Segments,
    bool AudioFollows = false,
    bool SendToWebhooks = true,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] DateTimeOffset? CopiedAt = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] DateTimeOffset? TranscribedAt = null);
