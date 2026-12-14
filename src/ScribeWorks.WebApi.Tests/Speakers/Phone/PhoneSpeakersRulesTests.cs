using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Speakers.Phone;

[TestFixture]
public class PhoneSpeakersRulesTests
{
    private static PhoneSpeakersInput Good() => new(
        "pyannote-segmentation-3.0",
        null,
        3,
        [new PhoneSpeakerName(1, "Lena"), new PhoneSpeakerName(3, "Mara")],
        [new PhoneTurnInput(0, 1000, 1), new PhoneTurnInput(1000, 2000, 2), new PhoneTurnInput(2500, 4000, 3)]);

    private static readonly int?[] GoodSegments = [1, 2, null, 3];

    private static string ErrorOf(PhoneSpeakersInput? block, IReadOnlyList<int?>? segments = null, int lines = 4)
        => Should.Throw<BadRequestException>(() => PhoneSpeakersRules.Validate(block, segments ?? GoodSegments, lines)).Message;

    [Test]
    public void Validate_WhenGood_ShouldPass()
    {
        Should.NotThrow(() => PhoneSpeakersRules.Validate(Good(), GoodSegments, 4));
    }

    [Test]
    public void Validate_WhenTouchingTurnsAndNoNames_ShouldPass()
    {
        var block = Good() with { Names = [], Turns = [new PhoneTurnInput(0, 1000, 1), new PhoneTurnInput(1000, 2000, 2), new PhoneTurnInput(2000, 3000, 3)] };

        Should.NotThrow(() => PhoneSpeakersRules.Validate(block, GoodSegments, 4));
    }

    [Test]
    public void Validate_WhenNoBlock_ShouldBeInvalid()
    {
        ErrorOf(null).ShouldBe("invalid_request");
    }

    [Test]
    public void Validate_WhenNoEngine_ShouldBeInvalid()
    {
        ErrorOf(Good() with { Engine = " " }).ShouldBe("invalid_request");
    }

    [TestCase(0)]
    [TestCase(51)]
    public void Validate_WhenCountOutsideOneToFifty_ShouldBeInvalid(int count)
    {
        ErrorOf(Good() with { Count = count }).ShouldBe("invalid_request");
    }

    [TestCase(0)]
    [TestCase(51)]
    public void Validate_WhenExpectedOutsideOneToFifty_ShouldBeInvalid(int expected)
    {
        ErrorOf(Good() with { Expected = expected }).ShouldBe("invalid_request");
    }

    [Test]
    public void Validate_WhenTurnSpeakerIsOutsideOneToCount_ShouldBeInvalid()
    {
        ErrorOf(Good() with { Turns = [.. Good().Turns, new PhoneTurnInput(5000, 6000, 4)] }).ShouldBe("invalid_request");
    }

    [Test]
    public void Validate_WhenTurnSpeakerIsZero_ShouldBeInvalid()
    {
        ErrorOf(Good() with { Turns = [.. Good().Turns, new PhoneTurnInput(5000, 6000, 0)] }).ShouldBe("invalid_request");
    }

    [Test]
    public void Validate_WhenSegmentSpeakerIsOutsideOneToCount_ShouldBeInvalid()
    {
        ErrorOf(Good(), [1, 2, null, 4]).ShouldBe("invalid_request");
    }

    [Test]
    public void Validate_WhenSegmentSpeakerIsZero_ShouldBeInvalid()
    {
        ErrorOf(Good(), [1, 2, null, 0]).ShouldBe("invalid_request");
    }

    [Test]
    public void Validate_WhenTurnsAreOutOfOrder_ShouldBeInvalid()
    {
        ErrorOf(Good() with { Turns = [new PhoneTurnInput(1000, 2000, 2), new PhoneTurnInput(0, 1000, 1), new PhoneTurnInput(2500, 4000, 3)] }).ShouldBe("invalid_request");
    }

    [Test]
    public void Validate_WhenTurnsOverlap_ShouldPass()
    {
        // The second turn starts inside the first and ends after it, the third lies wholly inside the second, and the last two start together.
        var block = Good() with { Turns = [new PhoneTurnInput(0, 1500, 1), new PhoneTurnInput(1000, 4000, 2), new PhoneTurnInput(2000, 2500, 3), new PhoneTurnInput(2000, 3000, 1)] };

        Should.NotThrow(() => PhoneSpeakersRules.Validate(block, GoodSegments, 4));
    }

    [Test]
    public void Validate_WhenATurnStartsBeforeZero_ShouldBeInvalid()
    {
        ErrorOf(Good() with { Turns = [new PhoneTurnInput(-1, 1000, 1), new PhoneTurnInput(1000, 2000, 2), new PhoneTurnInput(2500, 4000, 3)] }).ShouldBe("invalid_request");
    }

    [Test]
    public void Validate_WhenATurnIsEmpty_ShouldBeInvalid()
    {
        ErrorOf(Good() with { Turns = [new PhoneTurnInput(0, 0, 1), new PhoneTurnInput(1000, 2000, 2), new PhoneTurnInput(2500, 4000, 3)] }).ShouldBe("invalid_request");
    }

    [Test]
    public void Validate_WhenTheTurnsDoNotUseTheCount_ShouldBeInvalid()
    {
        ErrorOf(Good() with { Count = 4 }).ShouldBe("invalid_request");
    }

    [Test]
    public void Validate_WhenNoTurns_ShouldBeInvalid()
    {
        ErrorOf(Good() with { Turns = [] }).ShouldBe("invalid_request");
    }

    [Test]
    public void Validate_WhenTooManyTurns_ShouldBeInvalid()
    {
        ErrorOf(Good() with { Count = 1, Names = [], Turns = TurnsOfOneSpeaker(PhoneSpeakersRules.MAX_TURNS + 1) }).ShouldBe("invalid_request");
    }

    private static List<PhoneTurnInput> TurnsOfOneSpeaker(int count) => [.. Enumerable.Range(0, count).Select(i => new PhoneTurnInput(i * 10, (i * 10) + 10, 1))];

    [Test]
    public void Validate_WhenANameIsForAnUnknownNumber_ShouldBeInvalid()
    {
        ErrorOf(Good() with { Names = [new PhoneSpeakerName(4, "Nobody")] }).ShouldBe("invalid_request");
    }

    [Test]
    public void Validate_WhenANameRepeatsANumber_ShouldBeInvalid()
    {
        ErrorOf(Good() with { Names = [new PhoneSpeakerName(1, "Lena"), new PhoneSpeakerName(1, "Lena F")] }).ShouldBe("invalid_request");
    }

    [Test]
    public void Validate_WhenANameIsBlank_ShouldBeInvalid()
    {
        ErrorOf(Good() with { Names = [new PhoneSpeakerName(1, "  ")] }).ShouldBe("invalid_request");
    }

    [Test]
    public void Validate_WhenSegmentsAreNotTheLineCount_ShouldBeInvalid()
    {
        ErrorOf(Good(), [1, 2, null], 4).ShouldBe("invalid_request");
    }
}
