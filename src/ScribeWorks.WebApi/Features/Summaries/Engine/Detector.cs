using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// Stage 1 of Detect: one short request over the start of the transcript. An unreadable reply is asked for once more, then
// it is a bad-response failure. The 60% rule is the pipeline's; this returns the scores.
[RegisterSingleton(For = typeof(IDetector))]
public sealed class Detector(IRoutedCompletion completion) : IDetector
{
    private const int Attempts = 2;

    public async Task<DetectResult> DetectAsync(
        TranscriptInput transcript,
        IReadOnlyList<DetectCandidate> candidates,
        TaskRoute route,
        LlmRun run,
        CancellationToken cancellationToken)
    {
        var sample = DetectSample.Take(transcript);
        var messages = DetectPrompt.Build(transcript, sample, candidates);
        var answeredBy = route.Primary;
        for (var attempt = 0; attempt < Attempts; attempt++)
        {
            var routed = await completion.CompleteAsync(route, run, messages, cancellationToken);
            answeredBy = routed.MadeBy;
            var scores = DetectReplyParser.Parse(routed.Text, candidates);
            if (scores.Count == 0)
            {
                continue;
            }

            var best = scores[0];
            var next = scores.Count > 1 ? scores[1] : ((int Index, int Score)?)null;
            return new DetectResult(
                candidates[best.Index].TemplateId,
                best.Score,
                next == null ? null : candidates[next.Value.Index].TemplateId,
                next?.Score,
                sample.FromMs,
                sample.ToMs);
        }

        throw new LlmFailureException(new LlmFailure(
            LlmFailureKind.BadResponse,
            $"{answeredBy.Endpoint.Host} did not answer the template question in a form ScribeWorks could read.",
            answeredBy.Ref.ProviderId));
    }
}
