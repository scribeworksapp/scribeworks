using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using ScribeWorks.WebApi.Features.Corrections.Data;

namespace ScribeWorks.WebApi.Features.Corrections.Contracts;

/// <summary>
/// How the phone made a transcript (D32), sent with the first upload and with Transcribe again. Every field is optional; the speech
/// model's id and the phone's name still travel as Engine and PhoneName. It holds no transcript text.
/// </summary>
public record TranscriptionDetailsInput(
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] [param: StringLength(TranscriptionRun.DETAIL_MAX)] string? ModelFileVersion = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] [param: StringLength(TranscriptionRun.DETAIL_MAX)] string? AppVersion = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] [param: StringLength(TranscriptionRun.DETAIL_MAX)] string? OsVersion = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] DateTimeOffset? FinishedAt = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] [param: Range(0, long.MaxValue)] long? TranscribingMs = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] [param: Range(0, int.MaxValue)] int? HeatPauses = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] [param: Range(0, int.MaxValue)] int? BatteryPauses = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? VocabularyHints = null);
