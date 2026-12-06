using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Tests.Recordings;

// Pure label helpers (C4, C5), so unit tests.
public class SharingLabelsTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 5, 10, 0, 0, TimeSpan.Zero);

    [TestCase(0, "Private")]
    [TestCase(1, "Shared · 1")]
    [TestCase(2, "Shared · 2")]
    public void SharingLabels_WhenScopeIsPeople_ShouldCountPersonShares(int shares, string expected)
    {
        SharingLabels.For(LinkScope.People, shares).ShouldBe(expected);
    }

    [TestCase(0)]
    [TestCase(2)]
    public void SharingLabels_WhenScopeIsServer_ShouldBeLink(int shares)
    {
        SharingLabels.For(LinkScope.Server, shares).ShouldBe("Link");
    }

    [Test]
    public void SharingLabels_WhenSharedWithYou_ShouldSayDayAndWithYou()
    {
        SharingLabels.WithYou(new DateTimeOffset(2026, 12, 4, 8, 0, 0, TimeSpan.Zero), Now).ShouldBe("4 Dec · with you");
    }

    [Test]
    public void SharingLabels_WhenOpenedByLink_ShouldSayLinkAndDay()
    {
        SharingLabels.LinkOpened(new DateTimeOffset(2026, 12, 2, 8, 0, 0, TimeSpan.Zero), Now).ShouldBe("Link · 2 Dec");
    }

    [Test]
    public void SharingLabels_WhenSharedOn_ShouldSayShared()
    {
        SharingLabels.SharedOn(new DateTimeOffset(2026, 12, 4, 8, 0, 0, TimeSpan.Zero), Now).ShouldBe("Shared 4 Dec");
    }

    [Test]
    public void SharingLabels_WhenAdded_ShouldSayAdded()
    {
        SharingLabels.Added(new DateTimeOffset(2026, 12, 4, 8, 0, 0, TimeSpan.Zero), Now).ShouldBe("added 4 Dec");
    }

    [Test]
    public void SharingLabels_WhenFromAnotherYear_ShouldShowTheYear()
    {
        SharingLabels.Added(new DateTimeOffset(2025, 12, 4, 8, 0, 0, TimeSpan.Zero), Now).ShouldBe("added 4 Dec 2025");
    }

    [Test]
    public void SharingLabels_WhenOpenedToday_ShouldSayOpenedItToday()
    {
        SharingLabels.Opened(new DateTimeOffset(2026, 12, 5, 1, 0, 0, TimeSpan.Zero), Now).ShouldBe("opened it today");
    }

    [Test]
    public void SharingLabels_WhenOpenedEarlier_ShouldSayOpenedAndDay()
    {
        SharingLabels.Opened(new DateTimeOffset(2026, 12, 3, 23, 0, 0, TimeSpan.Zero), Now).ShouldBe("opened 3 Dec");
    }

    [Test]
    public void SharingLabels_WhenNeverOpened_ShouldBeNull()
    {
        SharingLabels.Opened(null, Now).ShouldBeNull();
    }
}
