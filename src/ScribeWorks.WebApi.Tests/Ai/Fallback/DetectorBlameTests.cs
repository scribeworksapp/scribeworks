using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Engine;

namespace ScribeWorks.WebApi.Tests.Ai.Fallback;

[TestFixture]
public class DetectorBlameTests
{
    private sealed class AnswersByFallback(RoutedModel fallback) : IRoutedCompletion
    {
        public Task<RoutedReply> CompleteAsync(TaskRoute route, LlmRun run, IReadOnlyList<LlmMessage> messages, CancellationToken cancellationToken)
            => Task.FromResult(new RoutedReply("not json at all", fallback, true, new LlmUsage(0, 0, null)));
    }

    [Test]
    public async Task Detect_WhenTheFallbacksAnswerIsUnreadable_ShouldBlameTheFallback()
    {
        var route = TestRoutes.To(
            new LlmEndpoint("https://primary.example.test/v1", null, "primary", 8192),
            LlmTask.Summary,
            new LlmEndpoint("https://fallback.example.test/v1", null, "fallback", 8192));
        var candidates = new[] { new DetectCandidate(Guid.NewGuid(), "Meeting", "Several people discussing work") };

        var failure = await Should.ThrowAsync<LlmFailureException>(() => new Detector(new AnswersByFallback(route.Fallback!))
            .DetectAsync(EngineFixtures.Transcript(20), candidates, route, TestRoutes.Run(), CancellationToken.None));

        failure.Failure.Kind.ShouldBe(LlmFailureKind.BadResponse);
        failure.Failure.ProviderId.ShouldBe(route.Fallback!.Ref.ProviderId);
        failure.Message.ShouldContain("fallback.example.test");
        failure.Message.ShouldNotContain("primary.example.test");
    }
}
