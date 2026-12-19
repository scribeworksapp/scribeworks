using ScribeWorks.WebApi.Features.VoiceProfiles.Page;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Shared;

[TestFixture]
public class SharedLabelsTests
{
    [TestCase(0, "Yours, and recordings made by people who join later.")]
    [TestCase(-1, "Yours, and recordings made by people who join later.")]
    [TestCase(1, "Yours, and recordings made by the 1 other person here today.")]
    [TestCase(13, "Yours, and recordings made by the 13 other people here today.")]
    public void EveryoneRecordings_When0Or1Or13Others_ShouldWordThePeople(int others, string expected)
    {
        VoiceLabels.EveryoneRecordings(others).ShouldBe(expected);
    }

    [Test]
    public void Signed_WhenBothAtOnce_ShouldSayAlso()
    {
        var at = new DateTimeOffset(2026, 12, 21, 10, 30, 0, TimeSpan.Zero);
        VoiceLabels.Signed("Lena Fischer", at, at, together: true).ShouldBe("Signed by Lena Fischer on 21 Dec 2026, also for everyone's recordings");
    }

    [Test]
    public void Signed_WhenSharedLater_ShouldGiveBothDates()
    {
        var own = new DateTimeOffset(2026, 12, 6, 9, 0, 0, TimeSpan.Zero);
        var shared = new DateTimeOffset(2026, 12, 21, 10, 30, 0, TimeSpan.Zero);
        VoiceLabels.Signed("Lena Fischer", own, shared).ShouldBe("Signed by Lena Fischer on 6 Dec 2026, and on 21 Dec 2026 for everyone's recordings");
    }

    [Test]
    public void Signed_WhenNeverShared_ShouldBeTheOwnLineOnly()
    {
        VoiceLabels.Signed("Lena Fischer", new DateTimeOffset(2026, 12, 6, 9, 0, 0, TimeSpan.Zero)).ShouldBe("Signed by Lena Fischer on 6 Dec 2026");
    }
}
