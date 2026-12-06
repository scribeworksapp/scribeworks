using ScribeWorks.WebApi.Features.Cleanup.Text;

namespace ScribeWorks.WebApi.Tests.Cleanup.Text;

[TestFixture]
public class CommonWordsTests
{
    [TestCase("the")]
    [TestCase("The Cat")]
    [TestCase("  in,  the   house ")]
    public void CommonWords_WhenEveryWordIsCommon_ShouldBeTrue(string form)
    {
        CommonWords.Contains(form).ShouldBeTrue();
    }

    [TestCase("Kubernetes")]
    [TestCase("the kubernetes")]
    [TestCase("สวัสดี")]
    [TestCase("")]
    [TestCase("   ")]
    public void CommonWords_WhenAWordIsRare_ShouldBeFalse(string form)
    {
        CommonWords.Contains(form).ShouldBeFalse();
    }
}
