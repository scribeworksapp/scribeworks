using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

// A test double for ISummaryEngine: Parts parts, each written as it finishes, except that the part at FailAtPart (0-based)
// always fails. Parts that have a saved note are skipped, as the real engine does.
public sealed class FakeEngine : ISummaryEngine
{
    public int Parts { get; set; } = 1;

    public int? FailAtPart { get; set; }

    // When set, every call fails at once with this failure (a provider that is down, a bad answer).
    public LlmFailure? FailWith { get; set; }

    public string? SuggestedTitle { get; set; }

    // The ids of the tags the model chose; null means it made no choice.
    public IReadOnlyList<Guid>? TagIds { get; set; }

    public int Calls { get; private set; }

    private readonly List<int> _savedNoteCounts = [];

    private readonly List<int> _writtenParts = [];

    public IReadOnlyList<int> SavedNoteCounts => _savedNoteCounts;

    public IReadOnlyList<int> WrittenParts => _writtenParts;

    public TaskRoute? LastRoute { get; private set; }

    public LlmRun? LastRun { get; private set; }

    public TemplateSpec? LastTemplate { get; private set; }

    public TranscriptInput? LastTranscript { get; private set; }

    public void Reset()
    {
        Parts = 1;
        FailAtPart = null;
        FailWith = null;
        SuggestedTitle = null;
        TagIds = null;
        Calls = 0;
        _savedNoteCounts.Clear();
        _writtenParts.Clear();
        LastRoute = null;
        LastRun = null;
        LastTemplate = null;
        LastTranscript = null;
    }

    public Task<EngineResult> SummariseAsync(
        TemplateSpec template,
        TranscriptInput transcript,
        TaskRoute route,
        LlmRun run,
        IReadOnlyList<PartNote> savedNotes,
        IProgress<PartProgress> progress,
        CancellationToken cancellationToken)
    {
        Calls++;
        LastRoute = route;
        LastRun = run;
        LastTemplate = template;
        LastTranscript = transcript;
        _savedNoteCounts.Add(savedNotes.Count);
        if (FailWith != null)
        {
            throw new LlmFailureException(FailWith);
        }
        progress.Report(new PartProgress(PartPhase.Summarising, 0, Parts, null));
        for (var i = 0; i < Parts; i++)
        {
            if (savedNotes.Any(n => n.Index == i))
            {
                progress.Report(new PartProgress(PartPhase.Summarising, i + 1, Parts, null));
                continue;
            }

            if (FailAtPart == i)
            {
                throw new LlmFailureException(new LlmFailure(LlmFailureKind.TimedOut, $"Part {i + 1} of {Parts} failed: example.com did not answer."));
            }

            _writtenParts.Add(i);
            progress.Report(new PartProgress(PartPhase.Summarising, i + 1, Parts, new PartNote(i, i * 10, (i * 10) + 9, $"notes {i}")));
        }

        if (Parts > 1)
        {
            progress.Report(new PartProgress(PartPhase.Combining, 0, 1, null));
            progress.Report(new PartProgress(PartPhase.Combining, 1, 1, null));
        }

        return Task.FromResult(new EngineResult($"## Overview\nMade with {template.Name}.", Parts, route.Primary, false, SuggestedTitle, TagIds));
    }
}
