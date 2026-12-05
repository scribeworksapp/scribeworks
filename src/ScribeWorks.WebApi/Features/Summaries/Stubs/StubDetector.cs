#pragma warning disable S1135 // The TODO below is the marker for the task that replaces this stub.
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Summaries.Stubs;

// TODO: replace with the detector that asks the model which candidate fits the start of the transcript.
[RegisterSingleton(For = typeof(IDetector))]
public sealed class StubDetector : IDetector
{
    public Task<DetectResult> DetectAsync(
        TranscriptInput transcript,
        IReadOnlyList<DetectCandidate> candidates,
        LlmEndpoint endpoint,
        CancellationToken cancellationToken)
        => Task.FromResult(new DetectResult(candidates[0].TemplateId, 100, null, null, 0, Math.Min(transcript.DurationMs, 180_000)));
}
