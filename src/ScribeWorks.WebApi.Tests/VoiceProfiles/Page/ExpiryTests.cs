using ScribeWorks.WebApi.Features.VoiceProfiles.Page;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Page;

[TestFixture]
public class ExpiryTests
{
    private static readonly DateTimeOffset EARLY = new(2026, 3, 1, 10, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset LATE = new(2026, 6, 1, 10, 0, 0, TimeSpan.Zero);

    [Test]
    public void Expiry_WhenNeverSeen_ShouldCountFromCreated()
    {
        VoiceExpiry.DateOf(null, EARLY, 12).ShouldBe(EARLY.AddMonths(12));
    }

    [Test]
    public void Expiry_WhenSeenAfterCreated_ShouldCountFromLastSeen()
    {
        VoiceExpiry.DateOf(LATE, EARLY, 6).ShouldBe(LATE.AddMonths(6));
    }

    [Test]
    public void Expiry_WhenCreatedAfterLastSeen_ShouldCountFromCreated()
    {
        VoiceExpiry.DateOf(EARLY, LATE, 6).ShouldBe(LATE.AddMonths(6));
    }
}
