using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Cleanup.Engine;

// One result per input segment, the parts that failed (raw index ranges, inclusive) and the counts the card shows.
// FailureKind is the kind of the last part failure, null when no part failed.
public sealed record CleanupOutput(
    IReadOnlyList<CleanSegmentResult> Segments,
    IReadOnlyList<FailedPart> FailedParts,
    int RemovedWords,
    int Rewrites,
    int VocabularyFixes,
    int KeptRawCount,
    LlmFailureKind? FailureKind = null);
