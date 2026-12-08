using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// Template + transcript + route in, C3 Markdown out. Splits long transcripts at segment boundaries, reports progress, and
// skips the parts that already have a saved note. Failures are LlmFailureException.
public interface ISummaryEngine
{
    Task<EngineResult> SummariseAsync(
        TemplateSpec template,
        TranscriptInput transcript,
        TaskRoute route,
        LlmRun run,
        IReadOnlyList<PartNote> savedNotes,
        IProgress<PartProgress> progress,
        CancellationToken cancellationToken);
}
