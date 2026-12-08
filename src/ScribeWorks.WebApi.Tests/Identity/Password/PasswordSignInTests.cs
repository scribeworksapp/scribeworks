using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Infrastructure.Identity.Password;
using ScribeWorks.WebApi.Tests.Dtos;

namespace ScribeWorks.WebApi.Tests.Identity.Password;

// POST /api/auth/password with the review account on: the right pair starts the same session cookie as Google sign-in, as an
// approved member; anything else is the same 401, and the caller's attempts are limited.
[TestFixture]
public class PasswordSignInTests : PasswordSignInFixture
{
    [Test]
    public async Task AuthOptions_WhenReviewAccountOn_ShouldOfferPassword()
    {
        var body = JsonNode.Parse(await AnonymousClient.GetStringAsync("/api/auth/options"));

        body!["password"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task SignIn_WhenEmailAndPasswordMatch_ShouldStartApprovedMemberSession()
    {
        using var browser = Browser();

        using var response = await PostPasswordAsync(browser, " APP.review@example.test", REVIEW_PASSWORD, "/device-sign-in?state=abc");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Headers.CacheControl!.NoStore.ShouldBeTrue();
        response.Headers.GetValues("Set-Cookie").ShouldContain(c => c.StartsWith("scribeworks-session=", StringComparison.Ordinal));
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["returnTo"]!.GetValue<string>().ShouldBe("/device-sign-in?state=abc");
        var me = await MeAsync(browser);
        me.GetProperty("signedIn").GetBoolean().ShouldBeTrue();
        me.GetProperty("email").GetString().ShouldBe(REVIEW_EMAIL);
        me.GetProperty("name").GetString().ShouldBe(TestAccountStartup.DISPLAY_NAME);
        me.GetProperty("state").GetString().ShouldBe("approved");
        me.GetProperty("isAdmin").GetBoolean().ShouldBeFalse();
    }

    [TestCase("https://evil.example/")]
    [TestCase("//evil.example")]
    [TestCase(null)]
    public async Task SignIn_WhenReturnToNotLocal_ShouldReturnHome(string? returnTo)
    {
        using var browser = Browser();

        using var response = await PostPasswordAsync(browser, REVIEW_EMAIL, REVIEW_PASSWORD, returnTo);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["returnTo"]!.GetValue<string>().ShouldBe("/");
    }

    [TestCase(REVIEW_EMAIL, "wrong password")]
    [TestCase(REVIEW_EMAIL, "Correct horse battery staple")]
    [TestCase("someone.else@example.test", REVIEW_PASSWORD)]
    [TestCase(ADMIN_EMAIL, REVIEW_PASSWORD)]
    [TestCase(null, null)]
    public async Task SignIn_WhenPairDoesNotMatch_ShouldRefuseWithoutSession(string? email, string? password)
    {
        using var browser = Browser();

        using var response = await PostPasswordAsync(browser, email, password);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await response.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldBe(PasswordSignIn.REFUSED);
        response.Headers.Contains("Set-Cookie").ShouldBeFalse();
        (await MeAsync(browser)).GetProperty("signedIn").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task SignIn_WhenOverLimit_ShouldReturn429EvenForRightPair()
    {
        using var browser = Browser();
        for (var attempt = 0; attempt < PasswordSignInLimiter.PER_MINUTE; attempt++)
        {
            using var wrong = await PostPasswordAsync(browser, REVIEW_EMAIL, "guess " + attempt);
            wrong.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        }

        using var response = await PostPasswordAsync(browser, REVIEW_EMAIL, REVIEW_PASSWORD);

        response.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
        (await response.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldBe(PasswordSignIn.TOO_MANY_ATTEMPTS);
    }

    // A cross-site form can only send form or text bodies, never JSON, so a body that isn't JSON never reaches the action
    // (it falls through to the signed-in fallback) and starts no session.
    [Test]
    public async Task SignIn_WhenNotJson_ShouldRefuseWithoutSession()
    {
        using var browser = Browser();
        using var body = new StringContent($"{{\"email\":\"{REVIEW_EMAIL}\",\"password\":\"{REVIEW_PASSWORD}\"}}", Encoding.UTF8, "text/plain");

        using var response = await browser.PostAsync("/api/auth/password", body);

        response.IsSuccessStatusCode.ShouldBeFalse();
        response.Headers.Contains("Set-Cookie").ShouldBeFalse();
        (await MeAsync(browser)).GetProperty("signedIn").GetBoolean().ShouldBeFalse();
    }
}
