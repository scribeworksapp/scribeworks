using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers.Engine;

[TestFixture]
public class ClusterVoicesTests
{
    private static SpeakerJoin.WindowResult Window(int index, params SpeakerJoin.WindowSpeaker[] speakers) => new(index, [], speakers);

    [Test]
    public void From_ShouldWeightCentroidsBySpeechAndNormalise()
    {
        var windows = new[]
        {
            Window(0, new SpeakerJoin.WindowSpeaker(0, [1.0, 0.0], 3000)),
            Window(1, new SpeakerJoin.WindowSpeaker(4, [0.0, 1.0], 1000)),
        };
        var speakerOf = new Dictionary<(int Window, int Local), int> { [(0, 0)] = 1, [(1, 4)] = 1 };

        var voices = ClusterVoices.From(windows, speakerOf);

        var print = voices[1].Print;
        print[0].ShouldBe(3f / MathF.Sqrt(10), 0.0001f);
        print[1].ShouldBe(1f / MathF.Sqrt(10), 0.0001f);
        Math.Sqrt(print.Sum(x => (double)x * x)).ShouldBe(1.0, 0.0001);
    }

    [Test]
    public void From_ShouldSumSpeechMs()
    {
        var windows = new[]
        {
            Window(0, new SpeakerJoin.WindowSpeaker(0, [1.0, 0.0], 3000), new SpeakerJoin.WindowSpeaker(1, [0.0, 1.0], 500)),
            Window(1, new SpeakerJoin.WindowSpeaker(0, [1.0, 0.0], 1200)),
        };
        var speakerOf = new Dictionary<(int Window, int Local), int> { [(0, 0)] = 1, [(1, 0)] = 1, [(0, 1)] = 2 };

        var voices = ClusterVoices.From(windows, speakerOf);

        voices[1].SpeechMs.ShouldBe(4200);
        voices[2].SpeechMs.ShouldBe(500);
    }

    [Test]
    public void From_WhenNoWindowSpeakerHasACentroid_ShouldGiveNoVoice()
    {
        var windows = new[] { Window(0, new SpeakerJoin.WindowSpeaker(0, null, 3000)) };
        var joined = SpeakerJoin.Join(
            [new SpeakerJoin.WindowResult(0, [new SpeakerJoin.WindowTurn(0, 3000, 0)], windows[0].Speakers)], SpeakerJoin.JoinOptions.Default(null));

        var voices = ClusterVoices.From(windows, joined.SpeakerOf);

        voices.ShouldBeEmpty();
    }
}
