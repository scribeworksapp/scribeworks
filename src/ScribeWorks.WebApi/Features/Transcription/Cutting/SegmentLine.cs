namespace ScribeWorks.WebApi.Features.Transcription.Cutting;

// A transcript line as the server makes it: times from our cuts, never from a model.
public sealed record SegmentLine(int StartMs, int EndMs, string Text, string? Language);
