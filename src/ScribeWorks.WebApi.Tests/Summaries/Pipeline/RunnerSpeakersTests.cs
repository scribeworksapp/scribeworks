using ScribeWorks.WebApi.Features.Summaries.Templates;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

// D6: the model gets speaker labels, but only when identification finished with more than one speaker.
[TestFixture]
public class RunnerSpeakersTests : RunnerFixture
{
    [Test]
    public async Task Run_WhenSpeakersAreNamed_ShouldSendTheirLabels()
    {
        var (id, _) = await QueuedAsync(mode: "fixed", fixedKey: BuiltInTemplates.MEETING);
        await SummarySpeakerSeed.AddAsync(Factory.Services, Clock, id, (1, "Joel", [0]), (2, null, [1]));

        await RunAsync(id);

        Engine.LastTranscript!.Segments.Select(s => s.Speaker).ShouldBe(["Joel", "Speaker 2"]);
    }

    [Test]
    public async Task Run_WhenOnlyOneSpeaker_ShouldSendNoLabels()
    {
        var (id, _) = await QueuedAsync(mode: "fixed", fixedKey: BuiltInTemplates.MEETING);
        await SummarySpeakerSeed.AddAsync(Factory.Services, Clock, id, (1, "Joel", [0, 1]));

        await RunAsync(id);

        Engine.LastTranscript!.Segments.ShouldAllBe(s => s.Speaker == null);
    }

    [Test]
    public async Task Run_WhenNotIdentified_ShouldSendNoLabels()
    {
        var (id, _) = await QueuedAsync(mode: "fixed", fixedKey: BuiltInTemplates.MEETING);

        await RunAsync(id);

        Engine.LastTranscript!.Segments.ShouldAllBe(s => s.Speaker == null);
    }
}
