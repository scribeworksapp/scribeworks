using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Tests.Events;

namespace ScribeWorks.WebApi.Tests.Agents.Tools;

// rename_speaker goes through the same service as the web, so it raises speakers.named too (webhooks).
[TestFixture]
[CancelAfter(60000)]
public class SpeakerNamedEventTests : ToolsFixture
{
    private readonly CapturingOutlet _outlet = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services.AddSingleton<IEventOutlet>(_outlet);

    [Test]
    public async Task RenameSpeaker_WhenAgentNamesASpeaker_ShouldRaiseSpeakersNamedWithTheNewLabel()
    {
        var (person, agent) = await PersonWithAgentAsync("spk-event@example.test");
        await using var _ = agent;
        var id = await UploadAsync(person, "Weekly sync", [Line(4, "Morning everyone."), Line(20, "Sounds good.")]);
        await SeedSpeakersAsync(id, (1, null, [0]), (2, "Mara", [1]));
        var (_, recording) = await agent.CallToolAsync(GetRecordingTool.NAME, new { recording = id });
        var speaker = recording.GetProperty("speakers").EnumerateArray().First().GetProperty("id").GetGuid();
        _outlet.Clear();

        var (isError, _) = await agent.CallToolAsync(RenameSpeakerTool.NAME, new { recording = id, speaker, name = "Lena" });

        isError.ShouldBeFalse();
        var raised = await _outlet.NextForAsync(id);
        raised.Type.ShouldBe(EventTypes.SPEAKERS_NAMED);
        raised.ActorId.ShouldBe(raised.OwnerId);
        raised.Data["speaker_id"].ShouldBe(speaker.ToString());
        raised.Data["number"].ShouldBe("1");
        raised.Data["name"].ShouldBe("Lena");
    }
}
