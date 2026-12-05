using ScribeWorks.WebApi.Features.Speakers;

namespace ScribeWorks.WebApi.Tests.Speakers;

// Pure helpers behind splitting a line.
[TestFixture]
public class LineSplitTests
{
    // start + duration x (atChar / text length), rounded to 100 ms.
    [TestCase(0L, 4200L, 6, 35, 700L)]
    [TestCase(4200L, 9800L, 6, 33, 5200L)]
    [TestCase(1000L, 2000L, 1, 2, 1500L)]
    [TestCase(0L, 1000L, 1, 8, 100L)]
    [TestCase(0L, 1000L, 3, 8, 400L)]
    public void StartOfSecondPart_ShouldBeStartPlusDurationTimesShareRoundedTo100Ms(long start, long end, int atChar, int length, long expected)
    {
        LineSplit.StartOfSecondPart(start, end, atChar, length).ShouldBe(expected);
    }

    [TestCase(1000L, 1040L, 1, 3)]
    [TestCase(1000L, 1040L, 2, 3)]
    [TestCase(950L, 1010L, 1, 2)]
    public void StartOfSecondPart_WhenRoundingLeavesTheLine_ShouldStayInsideIt(long start, long end, int atChar, int length)
    {
        var split = LineSplit.StartOfSecondPart(start, end, atChar, length);

        split.ShouldBeInRange(start, end);
    }

    [TestCase("one two", 4, true)]
    [TestCase("one two", 0, false)]
    [TestCase("one two", 7, false)]
    [TestCase("one two", 8, false)]
    [TestCase("one two", -1, false)]
    [TestCase("one two", 5, false)]
    [TestCase("one two", 3, false)]
    [TestCase("one  two", 4, false)]
    [TestCase("one  two", 5, true)]
    public void IsWordStart_ShouldBeTrueOnlyOnTheFirstLetterOfAWordInsideTheText(string text, int atChar, bool expected)
    {
        LineSplit.IsWordStart(text, atChar).ShouldBe(expected);
    }
}
