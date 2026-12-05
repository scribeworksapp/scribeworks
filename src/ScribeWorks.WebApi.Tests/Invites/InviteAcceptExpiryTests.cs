using ScribeWorks.WebApi.Infrastructure.Identity.Google;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Identity.Google;

namespace ScribeWorks.WebApi.Tests.Invites;

// An invite that expires before it is accepted. Its own fixture, because the fake clock only moves forward and every
// sign-in after this one would see a clock eight days ahead of the browser's cookie jar.
[TestFixture]
public class InviteAcceptExpiryTests : GoogleSignInFixture
{
    [Test]
    public async Task Invite_WhenExpired_ShouldRedirectInviteExpired()
    {
        var link = (await InviteHelpers.CreateInviteAsync(Client, ["expired@example.test"], "member"))["links"]![0]!;
        var token = InviteHelpers.TokenOf(link);
        using var browser = Browser();
        var query = await StartWithInviteAsync(browser, token);
        Clock.Advance(TimeSpan.FromDays(8));
        // Google's token is checked against the real time, so it is minted with that, while the app's clock has moved on.
        Provider.NextIdToken = Provider.Mint(CLIENT_ID, TimeProvider.System.GetUtcNow(), "sub-expired", "expired@example.test", "Expired", true, query["nonce"].ToString());

        using var response = await browser.GetAsync($"{GoogleSignInSetup.CALLBACK_PATH}?code=test-code&state={Uri.EscapeDataString(query["state"].ToString())}");

        response.Headers.Location!.OriginalString.ShouldBe($"/invite/{token}?error=invite_expired");
        await ShouldHaveNoSessionAsync(browser);
    }
}
