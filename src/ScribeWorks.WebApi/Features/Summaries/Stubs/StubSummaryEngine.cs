#pragma warning disable S1135 // The TODO below is the marker for the task that replaces this stub.
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Summaries.Stubs;

// TODO: replace with the engine that splits the transcript, asks the model for each part and combines the notes.
[RegisterSingleton(For = typeof(ISummaryEngine))]
public sealed class StubSummaryEngine : ISummaryEngine
{
    public Task<EngineResult> SummariseAsync(
        TemplateSpec template,
        TranscriptInput transcript,
        LlmEndpoint endpoint,
        IReadOnlyList<PartNote> savedNotes,
        IProgress<PartProgress> progress,
        CancellationToken cancellationToken)
        => Task.FromResult(new EngineResult(
            $"## Overview\nA stub summary of {transcript.Title}.\n\n## Key points\n- A stub point. [00:00]\n",
            1));
}
