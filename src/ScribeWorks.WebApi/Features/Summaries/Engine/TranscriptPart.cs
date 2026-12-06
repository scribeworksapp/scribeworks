namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// One slice of a transcript for one request: the segments' own indexes (inclusive) and the "[mm:ss] text" lines sent.
public sealed record TranscriptPart(int Index, int FirstSegmentIndex, int LastSegmentIndex, string Text);
