namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// The notes for one part, over an inclusive segment range. The runner saves each one as it arrives and hands the saved ones
// back to resume.
public sealed record PartNote(int Index, int FirstSegmentIndex, int LastSegmentIndex, string Notes);
