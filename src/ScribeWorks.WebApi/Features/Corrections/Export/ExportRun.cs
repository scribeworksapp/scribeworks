namespace ScribeWorks.WebApi.Features.Corrections.Export;

// The recording's current transcription run. Transcribed is upload, again or backfill.
public record ExportRun(string? SpeechModel, string? ModelFileVersion, string Transcribed, string? Phone, string? AppVersion, string? OsVersion, bool? VocabularyHints);
