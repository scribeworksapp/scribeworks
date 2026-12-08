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
}
