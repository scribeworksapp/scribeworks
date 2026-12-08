using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Vocabulary;

namespace ScribeWorks.WebApi.Features.Cleanup.Engine;

// What one engine call cleans: the raw segments (a subset when a failed part is retried), the mode, the merged vocabulary and
// the route to the model and the run its calls belong to.
public sealed record CleanupInput(
    IReadOnlyList<RawSegment> Segments,
    CleanupMode Mode,
    MergedVocabulary Vocabulary,
    TaskRoute Route,
    LlmRun Run);
