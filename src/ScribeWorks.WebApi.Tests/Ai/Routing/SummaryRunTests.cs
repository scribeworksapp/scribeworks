using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Templates;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Summaries.Pipeline;

namespace ScribeWorks.WebApi.Tests.Ai.Routing;

// What a summary job hands the seam: one run per job, and the model that made the version stored on it.
[TestFixture]
public class SummaryRunTests : RunnerFixture
{
    [Test]
    public async Task SummaryJob_ShouldStoreOneRunIdAndTheModelThatMadeIt()
    {
        var (id, _) = await QueuedAsync();
        Detector.Result = new DetectResult(Id(BuiltInTemplates.MEETING), 92, null, null, 0, 9_000);

        await RunAsync(id);

        var version = (await Probe.ReadAsync(id))!.Current!;
        Detector.LastRun!.RunId.ShouldNotBe(Guid.Empty);
        Engine.LastRun!.RunId.ShouldBe(Detector.LastRun.RunId);
        version.RunId.ShouldBe(Engine.LastRun.RunId);
        Engine.LastRun.RecordingId.ShouldBe(id);
        Engine.LastRun.Task.ShouldBe(LlmTask.Summary);
        Engine.LastRun.Kind.ShouldBe(LlmCallKind.Run);
        version.Model.ShouldBe("test-model");
        version.Host.ShouldBe("example.com");
    }

    [Test]
    public async Task SummaryJob_ShouldGiveEachJobItsOwnRunId()
    {
        var (first, _) = await QueuedAsync(mode: "fixed", fixedKey: BuiltInTemplates.MEETING);
        var (second, _) = await QueuedAsync(mode: "fixed", fixedKey: BuiltInTemplates.MEETING);

        await RunAsync(first);
        await RunAsync(second);

        var firstRun = (await Probe.ReadAsync(first))!.Current!.RunId;
        var secondRun = (await Probe.ReadAsync(second))!.Current!.RunId;
        firstRun.ShouldNotBeNull();
        secondRun.ShouldNotBeNull();
        firstRun.ShouldNotBe(secondRun);
    }

    [Test]
    public async Task SummaryJob_WithOverride_ShouldLogRegenerate()
    {
        var provider = await new AiKit(Factory.Services, Clock).ProviderAsync(p => p.Name = "Home GPU");
        await new AiKit(Factory.Services, Clock).ModelAsync(provider.Id, "qwen3:8b");
        var (id, _) = await QueuedAsync(mode: "fixed", fixedKey: BuiltInTemplates.MEETING);
        await SetOverrideAsync(id, provider.Id, "qwen3:8b");

        await RunAsync(id);

        Engine.LastRun!.Kind.ShouldBe(LlmCallKind.Regenerate);
        Engine.LastRoute!.Primary.Ref.ShouldBe(new ModelRef(provider.Id, "qwen3:8b"));
        Engine.LastRoute.Fallback.ShouldBeNull();
        var version = (await Probe.ReadAsync(id))!.Current!;
        version.Model.ShouldBe("qwen3:8b");
        version.RunId.ShouldBe(Engine.LastRun.RunId);
    }

    [Test]
    public async Task SummaryJob_WhenTheOverrideIsGone_ShouldFailInsteadOfUsingAnotherModel()
    {
        var (id, _) = await QueuedAsync(mode: "fixed", fixedKey: BuiltInTemplates.MEETING);
        await SetOverrideAsync(id, Guid.NewGuid(), "gone");

        await RunAsync(id);

        var summary = (await Probe.ReadAsync(id))!.Summary;
        summary.State.ShouldBe(SummaryState.Failed);
        summary.Error.ShouldBe("The model picked for this summary isn't available any more. Pick another.");
        Engine.Calls.ShouldBe(0);
    }

    private async Task SetOverrideAsync(Guid recordingId, Guid providerId, string modelId)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Summaries.Where(s => s.RecordingId == recordingId)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.OverrideProviderId, providerId).SetProperty(x => x.OverrideModelId, modelId));
    }
}
