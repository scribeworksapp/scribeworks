using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Tests.SummaryTemplates;

// A test double for the engine behind Try it: answers with canned Markdown (or a failure) and remembers what it was asked.
public sealed class FakeSummaryEngine : ISummaryEngine
{
    public const string MARKDOWN = "## Overview\nThey could not get the server address.\n## Their problems\n- The email went to spam. [03:41]\n- **Sam:** Send the address by text. [12:30]\n";

    public string Markdown { get; set; } = MARKDOWN;

    public int Parts { get; set; } = 2;

    public LlmFailure? Failure { get; set; }

    public int Calls { get; private set; }

    public TaskRoute? Route { get; private set; }

    public LlmRun? Run { get; private set; }

    public TemplateSpec? Template { get; private set; }

    public TranscriptInput? Transcript { get; private set; }

    public Task<EngineResult> SummariseAsync(TemplateSpec template, TranscriptInput transcript, TaskRoute route, LlmRun run, IReadOnlyList<PartNote> savedNotes, IProgress<PartProgress> progress, CancellationToken cancellationToken)
    {
        Calls++;
        Route = route;
        Run = run;
        Template = template;
        Transcript = transcript;
        return Failure != null ? throw new LlmFailureException(Failure) : Task.FromResult(new EngineResult(Markdown, Parts, route.Primary, false));
    }
}
