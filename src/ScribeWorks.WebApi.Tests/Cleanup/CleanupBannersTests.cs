using ScribeWorks.WebApi.Features.Cleanup;

namespace ScribeWorks.WebApi.Tests.Cleanup;

[TestFixture]
public class CleanupBannersTests
{
    [Test]
    public void CleanupBannersTests_WhenFormIsInsideUnspacedThaiOrJapanese_ShouldCountOccurrences()
    {
        CleanupBanners.Occurrences("แล้วก็ของกราฟานายังช้า กราฟานา", "กราฟานา").ShouldBe(2);
        CleanupBanners.Occurrences("ミニオを使い、ミニオ", "ミニオ").ShouldBe(2);
        CleanupBanners.Occurrences("ใช้post gresและ", "post gres").ShouldBe(1);
        CleanupBanners.Occurrences("ของกราฟานั", "กราฟาน").ShouldBe(0);
        CleanupBanners.Occurrences("google, go", "go").ShouldBe(1);
        CleanupBanners.Occurrences("my cube-nets friend", "cube nets").ShouldBe(0);
        CleanupBanners.Occurrences("cube-go", "go").ShouldBe(1);
    }
}
