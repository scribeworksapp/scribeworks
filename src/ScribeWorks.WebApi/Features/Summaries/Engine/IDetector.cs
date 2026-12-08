using ScribeWorks.WebApi.Features.Ai.Routing;

namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// Stage 1 of Detect: reads the start of the transcript (D14: the first 10%, 3 to 10 minutes, all of it if shorter) and picks
// among the candidates. It takes the whole transcript and chooses the sample itself, so the range it reports is its own.
public interface IDetector
{
    Task<DetectResult> DetectAsync(
        TranscriptInput transcript,
        IReadOnlyList<DetectCandidate> candidates,
        TaskRoute route,
        LlmRun run,
        CancellationToken cancellationToken);
}
