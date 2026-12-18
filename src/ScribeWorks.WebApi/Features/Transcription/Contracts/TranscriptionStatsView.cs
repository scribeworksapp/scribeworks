namespace ScribeWorks.WebApi.Features.Transcription.Contracts;

/// <summary>The figures strip of Settings › Transcription (K7).</summary>
public record TranscriptionStatsView(int Running, int Waiting, string? Last7DaysLabel, int Failed);
