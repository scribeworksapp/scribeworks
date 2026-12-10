using ScribeWorks.WebApi.Tests.Identity.Password;

namespace ScribeWorks.WebApi.Tests.Accounts;

// D31: making the review account at startup (EnsureApprovedAsync) is not use.
[TestFixture]
public class LastSeenStartupTests : PasswordSignInFixture
{
    [Test]
    public async Task TestAccountStartup_ShouldNotTouch()
    {
        (await LastSeenRead.OfAsync(this, REVIEW_EMAIL)).ShouldBeNull();
    }
}
