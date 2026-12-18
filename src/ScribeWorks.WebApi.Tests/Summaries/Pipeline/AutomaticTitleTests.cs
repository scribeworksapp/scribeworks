using ScribeWorks.WebApi.Features.Summaries.Pipeline;

namespace ScribeWorks.WebApi.Tests.Summaries.Pipeline;

[TestFixture]
public class AutomaticTitleTests
{
    [TestCase("Phone mic · 18 Dec 11:32", true)]
    [TestCase("Plaud · 5 Dec 07:15", true)]
    [TestCase("Weekly planning", false)]
    [TestCase("Planning · Android beta", false)]
    [TestCase("Phone mic · 18 Dec 11:32 with Lena", false)]
    public void Is_WhenGivenATitle_ShouldMatchOnlyThePhonesOwnPattern(string title, bool expected)
    {
        AutomaticTitle.Is(title).ShouldBe(expected);
    }
}
