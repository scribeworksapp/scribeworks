using ScribeWorks.WebApi.Tests.Identity.Password;

namespace ScribeWorks.WebApi.Tests.Accounts;

// D31: the review account's password sign-in counts as use once its checks pass.
[TestFixture]
public class LastSeenPasswordTests : PasswordSignInFixture
{
    [Test]
    public async Task PasswordSignIn_ShouldTouch()
    {
        await LastSeenRead.ClearAsync(this, REVIEW_EMAIL);
        using var browser = Browser();

        using var response = await PostPasswordAsync(browser, REVIEW_EMAIL, REVIEW_PASSWORD);

        response.IsSuccessStatusCode.ShouldBeTrue();
        (await LastSeenRead.OfAsync(this, REVIEW_EMAIL)).ShouldBe(Clock.GetUtcNow());
    }
}
