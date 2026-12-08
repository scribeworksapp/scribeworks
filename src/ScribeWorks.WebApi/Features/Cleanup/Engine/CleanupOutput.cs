using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Cleanup.Engine;

// One result per input segment, the parts that failed (raw index ranges, inclusive) and the counts the card shows.
// MadeBy is the last model to answer (the primary when none did) and ByFallback is true when any part came from the fallback.
// FailureKind is the kind of the last part failure, null when no part failed; FailedProviderId is that failure's provider.
public sealed record CleanupOutput(
    IReadOnlyList<CleanSegmentResult> Segments,
    IReadOnlyList<FailedPart> FailedParts,
    int RemovedWords,
    int Rewrites,
    int VocabularyFixes,
    int KeptRawCount,
    RoutedModel MadeBy,
    bool ByFallback,
    LlmFailureKind? FailureKind = null,
    Guid? FailedProviderId = null);
