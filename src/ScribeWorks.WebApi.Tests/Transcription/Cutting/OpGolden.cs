namespace ScribeWorks.WebApi.Tests.Transcription.Cutting;

public sealed record OpGolden(string Op, int StartMs, int EndMs, string? Text, string? Language, double? LevelDb);
