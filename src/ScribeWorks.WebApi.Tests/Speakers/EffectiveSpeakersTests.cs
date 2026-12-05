using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.Speakers;

// Pure helper tests (the documented exception to API-only tests).
[TestFixture]
public class EffectiveSpeakersTests
{
    private static Speaker NewSpeaker(int number, Guid? mergedInto = null, bool removed = false)
        => new() { Id = Guid.NewGuid(), Number = number, MergedIntoId = mergedInto, RemovedAt = removed ? DateTimeOffset.UnixEpoch : null };

    private static Dictionary<Guid, Speaker> Of(params Speaker[] speakers) => speakers.ToDictionary(s => s.Id);

    private static RecordingSegment Segment(Guid? machine, Guid? hand = null)
        => new() { Text = "x", MachineSpeakerId = machine, HandSpeakerId = hand };

    [Test]
    public void Of_WhenHandAndMachineDiffer_ShouldPreferHand()
    {
        var machine = NewSpeaker(1);
        var hand = NewSpeaker(2);

        EffectiveSpeakers.Of(Segment(machine.Id, hand.Id), Of(machine, hand)).ShouldBe(hand.Id);
    }

    [Test]
    public void Of_WhenOnlyMachine_ShouldUseMachine()
    {
        var machine = NewSpeaker(1);

        EffectiveSpeakers.Of(Segment(machine.Id), Of(machine)).ShouldBe(machine.Id);
    }

    [Test]
    public void Of_WhenNoSpeaker_ShouldBeNone()
    {
        EffectiveSpeakers.Of(Segment(null), Of()).ShouldBeNull();
    }

    [Test]
    public void Of_WhenMergeChainOfTwo_ShouldResolveToTheLastSpeaker()
    {
        var last = NewSpeaker(3);
        var middle = NewSpeaker(2, last.Id);
        var first = NewSpeaker(1, middle.Id);

        EffectiveSpeakers.Of(Segment(first.Id), Of(first, middle, last)).ShouldBe(last.Id);
    }

    [Test]
    public void Of_WhenSpeakerRemoved_ShouldBeNone()
    {
        var removed = NewSpeaker(1, removed: true);

        EffectiveSpeakers.Of(Segment(removed.Id), Of(removed)).ShouldBeNull();
    }

    [Test]
    public void Of_WhenMergedIntoARemovedSpeaker_ShouldBeNone()
    {
        var removed = NewSpeaker(2, removed: true);
        var merged = NewSpeaker(1, removed.Id);

        EffectiveSpeakers.Of(Segment(merged.Id), Of(merged, removed)).ShouldBeNull();
    }

    [Test]
    public void Of_WhenHandSpeakerRemoved_ShouldNotFallBackToMachine()
    {
        var machine = NewSpeaker(1);
        var hand = NewSpeaker(2, removed: true);

        EffectiveSpeakers.Of(Segment(machine.Id, hand.Id), Of(machine, hand)).ShouldBeNull();
    }

    [Test]
    public void Of_WhenMergeLoops_ShouldReturnNoneWithoutHanging()
    {
        var a = NewSpeaker(1);
        var b = NewSpeaker(2, a.Id);
        a.MergedIntoId = b.Id;

        EffectiveSpeakers.Of(Segment(a.Id), Of(a, b)).ShouldBeNull();
    }

    [Test]
    public void Of_WhenSpeakerIsUnknown_ShouldBeNone()
    {
        EffectiveSpeakers.Of(Segment(Guid.NewGuid()), Of()).ShouldBeNull();
    }

    [Test]
    public void Next_WhenSpeakersExist_ShouldCountMergedAndRemovedToo()
    {
        SpeakerNumbers.Next([]).ShouldBe(1);
        SpeakerNumbers.Next([NewSpeaker(1), NewSpeaker(4, removed: true)]).ShouldBe(5);
    }

    [Test]
    public void Of_WhenNameIsMissingOrBlank_ShouldGiveSpeakerNumber()
    {
        SpeakerLabel.Of(new Speaker { Number = 4, Name = "Mara Okafor" }).ShouldBe("Mara Okafor");
        SpeakerLabel.Of(new Speaker { Number = 4 }).ShouldBe("Speaker 4");
        SpeakerLabel.Of(new Speaker { Number = 4, Name = "  " }).ShouldBe("Speaker 4");
    }
}
