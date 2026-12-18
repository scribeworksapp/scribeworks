namespace ScribeWorks.WebApi.Tests.Transcription.Cutting;

public sealed record LineGolden(int StartMs, int EndMs, string Text, string? Language);
