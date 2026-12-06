using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers;

[TestFixture]
public class SpeakerCarryOverTests
{
    private static readonly Guid Anna = Guid.NewGuid();
    private static readonly Guid Ben = Guid.NewGuid();

    private static IReadOnlyDictionary<Guid, IReadOnlyList<(long StartMs, long EndMs)>> Talk(
        IReadOnlyList<(long StartMs, long EndMs)> anna, IReadOnlyList<(long StartMs, long EndMs)> ben)
        => new Dictionary<Guid, IReadOnlyList<(long StartMs, long EndMs)>> { [Anna] = anna, [Ben] = ben };

    [Test]
    public void Match_ShouldReuseTheOldSpeakerItOverlapsMostByTalkTime()
    {
        var talk = Talk([(0, 10_000)], [(10_000, 20_000)]);
        var turns = new[] { new SpeakerTurn(0, 2000, 3), new SpeakerTurn(2000, 9000, 4), new SpeakerTurn(10_000, 19_000, 3) };

        var matched = SpeakerCarryOver.Match(talk, turns);

        matched[3].ShouldBe(Ben);
        matched[4].ShouldBe(Anna);
    }

    [Test]
    public void Match_WhenTwoClustersWantTheSameSpeaker_ShouldGiveItToTheBiggerOverlapOnly()
    {
        var talk = Talk([(0, 10_000)], []);
        var turns = new[] { new SpeakerTurn(0, 3000, 1), new SpeakerTurn(3000, 10_000, 2) };

        var matched = SpeakerCarryOver.Match(talk, turns);

        matched.ShouldBe(new Dictionary<int, Guid> { [2] = Anna });
    }

    [Test]
    public void Match_WhenNothingOverlaps_ShouldMatchNobody()
    {
        SpeakerCarryOver.Match(Talk([(0, 1000)], [(1000, 2000)]), [new SpeakerTurn(5000, 6000, 1)]).ShouldBeEmpty();
    }

    [Test]
    public void Unmatched_ShouldRemoveAnOldSpeakerNobodyTookUnlessAHandLineOrAMergePointsAtIt()
    {
        var byHand = Guid.NewGuid();
        var byMerge = Guid.NewGuid();
        var lost = Guid.NewGuid();

        var gone = SpeakerCarryOver.Unmatched(
            [Anna, byHand, byMerge, lost], [Anna], new HashSet<Guid> { byHand }, new HashSet<Guid> { byMerge });

        gone.ShouldBe([lost]);
    }
}
