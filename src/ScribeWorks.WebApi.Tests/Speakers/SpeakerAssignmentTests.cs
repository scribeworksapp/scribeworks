using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.Speakers;

[TestFixture]
public class SpeakerAssignmentTests
{
    [Test]
    public void Assign_ShouldGiveALineTheClusterWithTheMostOverlap()
    {
        var turns = new[] { new SpeakerTurn(0, 3000, 5), new SpeakerTurn(3000, 10_000, 7) };

        SpeakerAssignment.Assign([(1000L, 8000L)], turns).ShouldBe([7]);
    }

    [Test]
    public void Assign_ShouldAddUpAClustersSeparateTurns()
    {
        var turns = new[] { new SpeakerTurn(0, 2000, 1), new SpeakerTurn(2000, 5000, 2), new SpeakerTurn(5000, 8000, 1) };

        SpeakerAssignment.Assign([(0L, 8000L)], turns).ShouldBe([1]);
    }

    [Test]
    public void Assign_WhenNothingOverlaps_ShouldLeaveTheLineWithoutACluster()
    {
        var turns = new[] { new SpeakerTurn(0, 1000, 1) };

        SpeakerAssignment.Assign([(1000L, 2000L), (5000L, 6000L)], turns).ShouldBe([null, null]);
    }

    [Test]
    public void Assign_WhenTwoClustersTie_ShouldTakeTheEarlierTurn()
    {
        var turns = new[] { new SpeakerTurn(4000, 6000, 2), new SpeakerTurn(2000, 4000, 9) };

        SpeakerAssignment.Assign([(2000L, 6000L)], turns).ShouldBe([9]);
    }
}
