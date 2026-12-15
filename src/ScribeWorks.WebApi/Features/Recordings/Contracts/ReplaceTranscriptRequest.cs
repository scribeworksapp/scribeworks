using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using ScribeWorks.WebApi.Features.Corrections.Contracts;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>
/// PUT /api/recordings/{id}/transcript (K7, D19): the phone's new transcript of a recording it already uploaded. Segments, Languages
/// and Speakers are as in the upload (CreateRecordingRequest); the recording's id, source, title and audio stay.
/// </summary>
public record ReplaceTranscriptRequest(
    string? PhoneName,
    string? Language,
    string? Engine,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] DateTimeOffset? TranscribedAt,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<LanguageSpanInput>? Languages,
    [param: Required, MaxLength(20_000)] IReadOnlyList<SegmentInput> Segments,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] PhoneSpeakersInput? Speakers = null,
    // How the phone made the transcript (D32); every field is optional.
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] TranscriptionDetailsInput? Transcription = null);
