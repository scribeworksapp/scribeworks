using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

// A test double for IDetector: answers with Result, or fails the first FailTimes calls.
public sealed class FakeDetector : IDetector
{
    public DetectResult? Result { get; set; }

    public int FailTimes { get; set; }

    // When set, every call fails at once with this failure.
    public LlmFailure? FailWith { get; set; }

    public int Calls { get; private set; }

    public TaskRoute? LastRoute { get; private set; }

    public LlmRun? LastRun { get; private set; }

    public IReadOnlyList<DetectCandidate> LastCandidates { get; private set; } = [];

    public void Reset()
    {
        Result = null;
        FailTimes = 0;
        FailWith = null;
        Calls = 0;
        LastRoute = null;
        LastRun = null;
        LastCandidates = [];
    }

    public Task<DetectResult> DetectAsync(TranscriptInput transcript, IReadOnlyList<DetectCandidate> candidates, TaskRoute route, LlmRun run, CancellationToken cancellationToken)
    {
        Calls++;
        LastRoute = route;
        LastRun = run;
        LastCandidates = candidates;
        if (FailWith != null)
        {
            throw new LlmFailureException(FailWith);
        }

        if (Calls <= FailTimes)
        {
            throw new LlmFailureException(new LlmFailure(LlmFailureKind.TimedOut, "example.com did not answer."));
        }

        return Task.FromResult(Result ?? throw new InvalidOperationException("The test set no detect result."));
    }
}
