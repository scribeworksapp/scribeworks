using ScribeWorks.WebApi.Features.Speakers;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Tests.Speakers;

// Pure helpers behind the speakers block.
[TestFixture]
public class SpeakerRowsTests
{
    [TestCase(new long[] { 1, 1, 1 }, new[] { 34, 33, 33 })]
    [TestCase(new long[] { 700, 600, 500, 433, 366, 300, 200, 18, 12 }, new[] { 22, 19, 16, 14, 12, 10, 6, 1, 0 })]
    [TestCase(new long[] { 0, 0 }, new[] { 0, 0 })]
    [TestCase(new long[] { 10 }, new[] { 100 })]
    public void Shares_WhenGivenTalkTimes_ShouldAddUpTo100(long[] talk, int[] expected)
    {
        var shares = SpeakerRows.Shares(talk);

        shares.ShouldBe(expected);
        if (talk.Sum() > 0)
        {
            shares.Sum().ShouldBe(100);
        }
    }

    [TestCase("Mara Okafor", 1, "MO")]
    [TestCase("joel", 2, "J")]
    [TestCase("Mary Jane Watson", 3, "MJ")]
    [TestCase(null, 7, "7")]
    [TestCase("  ", 8, "8")]
    public void InitialsOf_WhenGivenAName_ShouldUseUpToTwoInitialsOrTheNumber(string? name, int number, string expected)
    {
        SpeakerRows.InitialsOf(new Speaker { Name = name, Number = number }).ShouldBe(expected);
    }
}
