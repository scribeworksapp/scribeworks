using System.Net;

namespace ScribeWorks.WebApi.Tests.Identity.Google;

// POST /api/auth/sign-out ends a real session cookie.
[TestFixture]
public class SignOutTests : GoogleSignInFixture
{
    // Every Google sign-in of a new email is a pending person, so this is the pending case: sign-out must stay open to them.
    [Test]
    public async Task SignOut_WhenPending_ShouldClearCookie()
    {
        using var browser = Browser();
        using var signIn = await SignInAsync(browser, "sub-pending-out", "pending.out@example.test");
        (await MeAsync(browser)).GetProperty("signedIn").GetBoolean().ShouldBeTrue();

        using var response = await browser.PostAsync("/api/auth/sign-out", content: null);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var cleared = response.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("scribeworks-session=", StringComparison.Ordinal));
        cleared.ShouldStartWith("scribeworks-session=;");
        cleared.ToLowerInvariant().ShouldContain("expires=thu, 01 jan 1970");
        await ShouldHaveNoSessionAsync(browser);
    }

    [Test]
    public async Task SignOut_WhenSignedOut_ShouldReturn401()
    {
        using var browser = Browser();

        using var response = await browser.PostAsync("/api/auth/sign-out", content: null);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }
}
