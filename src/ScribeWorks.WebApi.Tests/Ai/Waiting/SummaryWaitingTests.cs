using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Summaries.Pipeline;
using ScribeWorks.WebApi.Features.Summaries.Templates;
using ScribeWorks.WebApi.Tests.Summaries;
using ScribeWorks.WebApi.Tests.Summaries.Pipeline;

namespace ScribeWorks.WebApi.Tests.Ai.Waiting;

// D16: a summary whose provider is down holds instead of failing.
[TestFixture]
public class SummaryWaitingTests : RunnerFixture
{
    private static readonly Guid Provider = Guid.NewGuid();

    [Test]
    public async Task SummaryJob_WhenNoCredit_ShouldWaitWithProviderAndRetryAt()
    {
        Engine.FailWith = new LlmFailure(LlmFailureKind.NoCredit, "example.com says the account has no credit left.", Provider);
        var (id, _) = await QueuedAsync(new SummarySpec { RequestedTemplateId = Id(BuiltInTemplates.LECTURE) });

        await RunAsync(id);

        var summary = (await Probe.ReadAsync(id))!.Summary;
        summary.State.ShouldBe(SummaryState.Waiting);
        summary.WaitingForProviderId.ShouldBe(Provider);
        summary.RetryAt.ShouldBe(Clock.GetUtcNow() + TimeSpan.FromMinutes(5));
        summary.Error.ShouldBeNull();
        summary.Position.ShouldBeNull();
        Engine.Calls.ShouldBe(1);
    }

    [Test]
    public async Task SummaryJob_WhenDetectFindsTheProviderDown_ShouldWait()
    {
        Detector.FailWith = new LlmFailure(LlmFailureKind.Unreachable, "example.com didn't answer.", Provider);
        var (id, _) = await QueuedAsync();

        await RunAsync(id);

        var summary = (await Probe.ReadAsync(id))!.Summary;
        summary.State.ShouldBe(SummaryState.Waiting);
        summary.WaitingForProviderId.ShouldBe(Provider);
    }

    [Test]
    public async Task SummaryJob_WhenBadResponse_ShouldFailAsToday()
    {
        Engine.FailWith = new LlmFailure(LlmFailureKind.BadResponse, "example.com sent something that isn't an answer.", Provider);
        var (id, _) = await QueuedAsync(new SummarySpec { RequestedTemplateId = Id(BuiltInTemplates.LECTURE) });

        await RunAsync(id);

        var summary = (await Probe.ReadAsync(id))!.Summary;
        summary.State.ShouldBe(SummaryState.Failed);
        summary.Error.ShouldBe("example.com sent something that isn't an answer.");
        summary.WaitingForProviderId.ShouldBeNull();
        summary.RetryAt.ShouldBeNull();
        Engine.Calls.ShouldBe(3);
    }

    [Test]
    public async Task SummaryJob_WhenModelGoneWithNoFallback_ShouldFailWithPickAnotherModel()
    {
        Engine.FailWith = new LlmFailure(LlmFailureKind.ModelNotFound, "example.com has no model test-model.", Provider);
        var (id, _) = await QueuedAsync(new SummarySpec { RequestedTemplateId = Id(BuiltInTemplates.LECTURE) });

        await RunAsync(id);

        var summary = (await Probe.ReadAsync(id))!.Summary;
        summary.State.ShouldBe(SummaryState.Failed);
        summary.Error.ShouldBe(SummaryJobRunner.MODEL_GONE_TEXT);
        Engine.Calls.ShouldBe(1);
    }
}
