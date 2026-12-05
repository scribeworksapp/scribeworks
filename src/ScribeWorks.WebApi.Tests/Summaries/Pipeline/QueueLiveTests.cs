using System.Text.Json;
using Microsoft.AspNetCore.Http.Connections;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Tests.Live;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

// A summary reaching Ready or Failed tells the owner's open screens to re-read (contract L1's recordingChanged), over the
// real hub, so the recordings list and the card change without waiting for a poll.
[TestFixture]
public class QueueLiveTests : QueueFixture
{
    [Test]
    public async Task Run_WhenSummaryBecomesReady_ShouldSendRecordingChangedToOwner()
    {
        Settings.Setup = FakeLlmSettings.Ready() with { AutoSummarise = false };
        var id = await UploadAsync();
        await using var receiver = await HubReceiver.StartAsync(Factory, ADMIN_EMAIL, HttpTransportType.WebSockets);

        await Queue.EnqueueAsync(new(id, SummaryJobReason.Requested));
        await WhenIdleAsync();

        EventOf(await receiver.NextAsync()).ShouldBe(("recordingChanged", id));
    }

    [Test]
    public async Task Run_WhenRunnerThrows_ShouldSendRecordingChangedToOwner()
    {
        Settings.Setup = FakeLlmSettings.Ready() with { AutoSummarise = false };
        var id = await UploadAsync();
        Runner.FailOn(id);
        await using var receiver = await HubReceiver.StartAsync(Factory, ADMIN_EMAIL, HttpTransportType.WebSockets);

        await Queue.EnqueueAsync(new(id, SummaryJobReason.Requested));
        await WhenIdleAsync();

        EventOf(await receiver.NextAsync()).ShouldBe(("recordingChanged", id));
    }

    private static (string? Type, Guid RecordingId) EventOf(JsonElement frame)
        => (frame.GetProperty("type").GetString(), frame.GetProperty("recordingId").GetGuid());
}
