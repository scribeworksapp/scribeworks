using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Corrections.Export;

// One line of manifest.jsonl (C5, golden export-manifest-line.json). The first three keys are the NeMo manifest's own.
public record ExportManifestLine(
    [property: JsonPropertyName("audio_filepath")] string AudioFilepath,
    [property: JsonPropertyName("duration")] double Duration,
    [property: JsonPropertyName("text")] string Text,
    [property: JsonPropertyName("id")] string Id,
    [property: JsonPropertyName("recording")] string Recording,
    [property: JsonPropertyName("person")] string Person,
    [property: JsonPropertyName("line")] int Line,
    [property: JsonPropertyName("offset")] double Offset,
    [property: JsonPropertyName("heard_text")] string HeardText,
    [property: JsonPropertyName("clean_text")] string? CleanText,
    [property: JsonPropertyName("language")] string? Language,
    [property: JsonPropertyName("changes")] IReadOnlyList<ExportManifestChange> Changes,
    [property: JsonPropertyName("speech_model")] string? SpeechModel,
    [property: JsonPropertyName("model_file_version")] string? ModelFileVersion,
    [property: JsonPropertyName("transcribed")] string Transcribed,
    [property: JsonPropertyName("phone")] string? Phone,
    [property: JsonPropertyName("app_version")] string? AppVersion,
    [property: JsonPropertyName("os_version")] string? OsVersion,
    [property: JsonPropertyName("vocabulary_hints")] bool? VocabularyHints,
    [property: JsonPropertyName("cleanup_mode")] string? CleanupMode,
    [property: JsonPropertyName("cleanup_model")] string? CleanupModel);
