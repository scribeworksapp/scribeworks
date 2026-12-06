using ScribeWorks.WebApi.Features.Summaries.Engine;

namespace ScribeWorks.WebApi.Tests.Summaries;

// Unit tests for a pure helper (the one allowed kind besides black-box API tests).
[TestFixture]
public class TokenEstimateTests
{
    [Test]
    public void PartsFor_When9000WordsAt8k_ShouldBe4()
    {
        TokenEstimate.PartsForWords(9000, 8192).ShouldBe(4);
    }

    [Test]
    public void PartsFor_WhenTranscriptFitsOnePart_ShouldBe1()
    {
        TokenEstimate.PartsFor(characters: 4 * 4915, contextTokens: 8192).ShouldBe(1);
    }

    [Test]
    public void PartsFor_WhenOneCharacterOverOnePart_ShouldBe2()
    {
        TokenEstimate.PartsFor(characters: (4 * 4915) + 1, contextTokens: 8192).ShouldBe(2);
    }

    [Test]
    public void PartsFor_WhenEmpty_ShouldBe1()
    {
        TokenEstimate.PartsFor(0, 8192).ShouldBe(1);
    }

    [Test]
    public void PartBudgetTokens_WhenWindowIsLarge_ShouldStopAtSixThousand()
    {
        TokenEstimate.PartBudgetTokens(32_768).ShouldBe(6000);
        TokenEstimate.PartBudgetTokens(1_000_000).ShouldBe(6000);
    }

    [Test]
    public void PartsFor_When12400TokenLectureAt32k_ShouldBe3()
    {
        TokenEstimate.PartsFor(characters: 4 * 12_400, contextTokens: 32_768).ShouldBe(3);
    }

    [Test]
    public void PartBudgetTokens_WhenWindowGiven_ShouldBeSixtyPercent()
    {
        TokenEstimate.PartBudgetTokens(10_000).ShouldBe(6000);
    }

    [Test]
    public void TokensOf_WhenCharactersGiven_ShouldDivideByFourRoundingUp()
    {
        TokenEstimate.TokensOf(8).ShouldBe(2);
        TokenEstimate.TokensOf(9).ShouldBe(3);
    }

    [Test]
    public void PartsFor_WhenWindowIsZero_ShouldThrow()
    {
        Should.Throw<ArgumentOutOfRangeException>(() => TokenEstimate.PartsFor(100, 0));
    }
}
