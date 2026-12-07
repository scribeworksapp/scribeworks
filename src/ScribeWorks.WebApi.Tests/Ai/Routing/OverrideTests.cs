using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Tests.Summaries.Pipeline;

namespace ScribeWorks.WebApi.Tests.Ai.Routing;

[TestFixture]
public class OverrideTests : QueueFixture
{
    [Test]
    public async Task Enqueue_WithOverride_ShouldStoreIt()
    {
        var id = await UploadAsync();
        await WhenIdleAsync();
        var picked = new ModelRef(Guid.NewGuid(), "qwen3:8b");

        await Queue.EnqueueAsync(new SummaryJob(id, SummaryJobReason.Requested, OverrideModel: picked));
        await WhenIdleAsync();

        var summary = (await Probe.ReadAsync(id))!.Summary;
        summary.OverrideProviderId.ShouldBe(picked.ProviderId);
        summary.OverrideModelId.ShouldBe("qwen3:8b");
    }

    [Test]
    public async Task Enqueue_WithoutOverride_ShouldClearAnOldOne()
    {
        var id = await UploadAsync();
        await WhenIdleAsync();
        await Queue.EnqueueAsync(new SummaryJob(id, SummaryJobReason.Requested, OverrideModel: new ModelRef(Guid.NewGuid(), "qwen3:8b")));
        await WhenIdleAsync();

        await Queue.EnqueueAsync(new SummaryJob(id, SummaryJobReason.Requested));
        await WhenIdleAsync();

        var summary = (await Probe.ReadAsync(id))!.Summary;
        summary.OverrideProviderId.ShouldBeNull();
        summary.OverrideModelId.ShouldBeNull();
    }
}
