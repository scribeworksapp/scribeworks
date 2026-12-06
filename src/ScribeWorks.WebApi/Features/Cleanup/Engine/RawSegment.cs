namespace ScribeWorks.WebApi.Features.Cleanup.Engine;

// A raw transcript segment handed to the engine. Index is the raw segment's index, which keys the result.
public sealed record RawSegment(int Index, long StartMs, long EndMs, string Text);
