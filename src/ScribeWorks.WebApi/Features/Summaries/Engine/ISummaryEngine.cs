using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// Template + transcript + endpoint in, C3 Markdown out. Splits long transcripts at segment boundaries, reports progress, and
// skips the parts that already have a saved note. Failures are LlmFailureException.
public interface ISummaryEngine
{
    Task<EngineResult> SummariseAsync(
        TemplateSpec template,
        TranscriptInput transcript,
        LlmEndpoint endpoint,
        IReadOnlyList<PartNote> savedNotes,
        IProgress<PartProgress> progress,
        CancellationToken cancellationToken);
}
