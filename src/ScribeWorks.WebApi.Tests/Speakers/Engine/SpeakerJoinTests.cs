using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers.Engine;

[TestFixture]
public class SpeakerJoinTests
{
    [Test]
    public void Join_WithNoWindows_ShouldGiveNoTurns()
    {
        var result = SpeakerJoin.Join([], SpeakerJoin.JoinOptions.Default(null));

        result.Turns.ShouldBeEmpty();
        result.Count.ShouldBe(0);
    }

    [Test]
    public void Join_WithOnlyNullCentroids_ShouldFoldIntoOneSpeaker()
    {
        var window = new SpeakerJoin.WindowResult(
            0,
            [new SpeakerJoin.WindowTurn(0, 3000, 0), new SpeakerJoin.WindowTurn(3000, 5000, 1)],
            [new SpeakerJoin.WindowSpeaker(0, null, 3000), new SpeakerJoin.WindowSpeaker(1, null, 2000)]);

        var result = SpeakerJoin.Join([window], SpeakerJoin.JoinOptions.Default(null));

        result.Count.ShouldBe(1);
        result.Turns.Select(turn => turn.Speaker).ShouldBe([1, 1]);
    }

    [Test]
    public void Number_ShouldFollowTheFirstTurnAndNumberTurnlessClustersLast()
    {
        var turns = new[] { new SpeakerJoin.JoinedTurn(0, 10, 2), new SpeakerJoin.JoinedTurn(10, 20, 0) };

        var numbers = SpeakerJoin.Number(3, turns);

        numbers.ShouldBe([2, 3, 1]);
    }

    [Test]
    public void Join_ShouldMapEveryWindowSpeakerWithACentroidToItsJoinedNumber()
    {
        var windows = new[]
        {
            new SpeakerJoin.WindowResult(
                0,
                [new SpeakerJoin.WindowTurn(0, 30000, 0), new SpeakerJoin.WindowTurn(30000, 60000, 1)],
                [new SpeakerJoin.WindowSpeaker(0, [1.0, 0.0], 30000), new SpeakerJoin.WindowSpeaker(1, [0.0, 1.0], 30000)]),
            new SpeakerJoin.WindowResult(
                1,
                [new SpeakerJoin.WindowTurn(60000, 90000, 0), new SpeakerJoin.WindowTurn(90000, 120000, 1)],
                [new SpeakerJoin.WindowSpeaker(0, [0.0, 1.0], 30000), new SpeakerJoin.WindowSpeaker(1, [1.0, 0.0], 30000)]),
        };

        var result = SpeakerJoin.Join(windows, new SpeakerJoin.JoinOptions(0.5, null, 0.02, 10, 45, 0.7));

        result.SpeakerOf.OrderBy(pair => pair.Key).Select(pair => pair.Value).ShouldBe([1, 2, 2, 1]);
        result.SpeakerOf.Keys.Order().ShouldBe([(0, 0), (0, 1), (1, 0), (1, 1)]);
    }

    [Test]
    public void Join_WithDefaultOptions_ShouldKeepSimilarVoicesOfOneWindowApart()
    {
        // Two voices 0.65 alike that each spoke 45 s in the window.
        var window = new SpeakerJoin.WindowResult(
            0,
            [new SpeakerJoin.WindowTurn(0, 45000, 0), new SpeakerJoin.WindowTurn(45000, 90000, 1)],
            [new SpeakerJoin.WindowSpeaker(0, [1.0, 0.0], 45000), new SpeakerJoin.WindowSpeaker(1, [0.65, Math.Sqrt(1 - 0.65 * 0.65)], 45000)]);

        var result = SpeakerJoin.Join([window], SpeakerJoin.JoinOptions.Default(null));

        result.Count.ShouldBe(2);
        result.Turns.Select(turn => turn.Speaker).ShouldBe([1, 2]);
    }

    [Test]
    public void Join_ShouldLeaveOutWindowSpeakersWithoutACentroid()
    {
        var window = new SpeakerJoin.WindowResult(
            0,
            [new SpeakerJoin.WindowTurn(0, 30000, 0), new SpeakerJoin.WindowTurn(30000, 33000, 1)],
            [new SpeakerJoin.WindowSpeaker(0, [1.0, 0.0], 30000), new SpeakerJoin.WindowSpeaker(1, null, 3000)]);

        var result = SpeakerJoin.Join([window], SpeakerJoin.JoinOptions.Default(null));

        result.SpeakerOf.Keys.ShouldBe([(0, 0)]);
    }
}
