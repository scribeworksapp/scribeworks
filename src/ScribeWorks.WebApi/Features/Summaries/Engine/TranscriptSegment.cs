namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// Speaker is the effective speaker's label, set only when the recording has more than one identified speaker.
public sealed record TranscriptSegment(int Index, long StartMs, long EndMs, string Text, string? Speaker = null);
