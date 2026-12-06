using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Vocabulary;

namespace ScribeWorks.WebApi.Features.Cleanup.Engine;

// What one engine call cleans: the raw segments (a subset when a failed part is retried), the mode, the merged vocabulary and
// the model endpoint.
public sealed record CleanupInput(
    IReadOnlyList<RawSegment> Segments,
    CleanupMode Mode,
    MergedVocabulary Vocabulary,
    LlmEndpoint Endpoint);
