namespace ScribeWorks.WebApi.Features.Summaries.Engine;

public sealed record TranscriptSegment(int Index, long StartMs, long EndMs, string Text);
