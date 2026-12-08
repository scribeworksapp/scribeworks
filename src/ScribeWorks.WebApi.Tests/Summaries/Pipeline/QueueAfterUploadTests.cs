using ScribeWorks.WebApi.Features.Summaries.Data;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Tests.Ai.Kit;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

// Which uploads get queued. A skipped upload gets no summary row: none, notSetUp and tooShort are worked out when the card is built.
[TestFixture]
public class QueueAfterUploadTests : QueueFixture
{
    [Test]
    public async Task AfterUpload_WhenAutoOn_ShouldQueueAndRunIt()
    {
        var id = await UploadAsync();
        await WhenIdleAsync();

        Runner.Calls.ShouldContain(id);
        var row = (await Probe.ReadAsync(id))!.Summary;
        row.Reason.ShouldBe(SummaryJobReason.Upload);
        row.RequestedTemplateId.ShouldBeNull();
    }

    [Test]
    public async Task AfterUpload_WhenAutoOff_ShouldLeaveNone()
    {
        Settings.Setup = FakeLlmSettings.Ready() with { AutoSummarise = false };

        var id = await UploadAsync();
        await WhenIdleAsync();

        (await Probe.ReadAsync(id)).ShouldBeNull();
        Runner.Calls.ShouldNotContain(id);
    }

    [Test]
    public async Task AfterUpload_WhenNotSetUp_ShouldMarkNotSetUp()
    {
        await Ai.ClearTasksAsync();

        var id = await UploadAsync();
        await WhenIdleAsync();

        (await Probe.ReadAsync(id)).ShouldBeNull();
        Runner.Calls.ShouldNotContain(id);
    }

    [Test]
    public async Task AfterUpload_WhenUnder80Words_ShouldMarkTooShort()
    {
        var id = await UploadAsync(words: 79);
        var longEnough = await UploadAsync(words: 80);
        await WhenIdleAsync();

        (await Probe.ReadAsync(id)).ShouldBeNull();
        Runner.Calls.ShouldNotContain(id);
        Runner.Calls.ShouldContain(longEnough);
    }

    [Test]
    public async Task AfterUpload_WhenThaiOfRealisticLength_ShouldQueueIt()
    {
        var id = await UploadTextAsync(ThaiSamples.VoiceNote, "th");
        var tiny = await UploadTextAsync(ThaiSamples.Tiny, "th");
        await WhenIdleAsync();

        Runner.Calls.ShouldContain(id);
        Runner.Calls.ShouldNotContain(tiny);
        (await Probe.ReadAsync(tiny)).ShouldBeNull();
    }

    [Test]
    public async Task Requested_WhenAutoOff_ShouldStillQueue()
    {
        await Ai.ClearTasksAsync();
        Settings.Setup = FakeLlmSettings.Ready() with { AutoSummarise = false };
        var id = await UploadAsync(words: 10);
        var template = Guid.NewGuid();

        await Queue.EnqueueAsync(new(id, Features.Summaries.SummaryJobReason.Requested, template));
        await WhenIdleAsync();

        Runner.Calls.ShouldBe([id]);
        var row = (await Probe.ReadAsync(id))!.Summary;
        row.Reason.ShouldBe(SummaryJobReason.Requested);
        row.RequestedTemplateId.ShouldBe(template);
        row.RequestedByUserId.ShouldBeNull();
    }

    [Test]
    public async Task Requested_WhenAPersonAsked_ShouldKeepWhoOnTheRow()
    {
        var id = await UploadAsync();
        await WhenIdleAsync();
        var asker = Guid.NewGuid();

        await Queue.EnqueueAsync(new(id, Features.Summaries.SummaryJobReason.Requested, null, asker));
        await WhenIdleAsync();

        (await Probe.ReadAsync(id))!.Summary.RequestedByUserId.ShouldBe(asker);
    }
}
