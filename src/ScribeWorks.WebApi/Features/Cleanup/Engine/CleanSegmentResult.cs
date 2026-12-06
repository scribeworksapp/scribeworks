using ScribeWorks.WebApi.Features.Cleanup.Data;

namespace ScribeWorks.WebApi.Features.Cleanup.Engine;

// The clean text of one input segment, keyed by its raw index. Fixes are offsets into Text.
public sealed record CleanSegmentResult(int Index, string Text, bool ParagraphStart, bool KeptRaw, IReadOnlyList<CleanSegmentFix> Fixes);
