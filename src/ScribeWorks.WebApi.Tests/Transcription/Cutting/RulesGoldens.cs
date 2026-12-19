namespace ScribeWorks.WebApi.Tests.Transcription.Cutting;

public sealed record RulesGoldens(IReadOnlyList<LevelGolden> Levels, IReadOnlyList<NoiseGolden> Noise, IReadOnlyList<RetryGolden> Retries);
