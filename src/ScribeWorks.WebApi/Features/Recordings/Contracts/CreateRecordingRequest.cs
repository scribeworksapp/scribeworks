using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using ScribeWorks.WebApi.Features.Corrections.Contracts;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>
/// POST /api/recordings (C1). SourceKind is "mic", "file" or "plaud"; R1 maps it to the enum. Creating raises recording.uploaded,
/// and transcript.ready too unless the server is to transcribe it; the audio link answers 404 until the audio arrives. SendToWebhooks is the recording's webhook opt-out (H1). CopiedAt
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
    bool SendToWebhooks = true,
    // Optional bookmark offsets in ms. The service answers 400 for more than 1,000, a negative one or one past DurationMs, and stores them sorted without duplicates.
    IReadOnlyList<long>? BookmarksMs = null,
    // How the recording was started: "app" (the default) or "lockScreen" (the Android tile, the iPhone control, Siri or the Action button).
    [param: AllowedValues("app", "lockScreen", null)] string? StartedFrom = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] DateTimeOffset? CopiedAt = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] DateTimeOffset? TranscribedAt = null,
    // The speakers the phone found (C5). Absent for a phone that did not look for them.
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] PhoneSpeakersInput? Speakers = null,
    // The languages that were on while recording (K6). LanguagesRules answers 400 with field "languages" for a bad list.
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<LanguageSpanInput>? Languages = null,
    // How the phone made the transcript (D32); every field is optional.
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] TranscriptionDetailsInput? Transcription = null,
    // Ask the server to transcribe (K3). With it Segments must be empty and Speakers null. Absent for a phone that transcribed.
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] TranscribeOnInput? TranscribeOn = null);
