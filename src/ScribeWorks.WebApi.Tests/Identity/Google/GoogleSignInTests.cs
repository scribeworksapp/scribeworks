using System.Net;
using ScribeWorks.WebApi.Infrastructure.Identity.Google;

namespace ScribeWorks.WebApi.Tests.Identity.Google;

// Sign-in with Google end to end against TestIdentityProvider: the person lands where they were going with a session, and
// every refusal lands on /sign-in?error=<code> with no session.
[TestFixture]
public class GoogleSignInTests : GoogleSignInFixture
{
    [Test]
    public async Task GoogleCallback_WhenAdminEmailFirst_ShouldSignInApprovedAdmin()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        await using var host = NewHost("first.admin@example.test", dbPath);
        using var browser = BrowserOn(host);

        using var response = await SignInAsync(browser, "sub-first-admin", " First.Admin@Example.test ", "First Admin");

        response.StatusCode.ShouldBe(HttpStatusCode.Redirect);
        response.Headers.Location!.OriginalString.ShouldBe("/recordings");
        var me = await MeAsync(browser);
        me.GetProperty("state").GetString().ShouldBe("approved");
        me.GetProperty("isAdmin").GetBoolean().ShouldBeTrue();
        await host.DisposeAsync();
        TestAppFactory.DeleteDatabase(dbPath);
    }

    [Test]
    public async Task GoogleCallback_WhenNewEmail_ShouldSignInPending()
    {
        using var browser = Browser();

        using var response = await SignInAsync(browser, "sub-pending", "pending.person@example.test", "Pending Person", picture: "https://images.example/p.png");

        response.Headers.Location!.OriginalString.ShouldBe("/recordings");
        var me = await MeAsync(browser);
        me.GetProperty("state").GetString().ShouldBe("pending");
        me.GetProperty("isAdmin").GetBoolean().ShouldBeFalse();
        me.GetProperty("name").GetString().ShouldBe("Pending Person");
        me.GetProperty("photoUrl").GetString().ShouldBe("https://images.example/p.png");
    }

    [Test]
    public async Task GoogleCallback_WhenRejectedUser_ShouldNotSignIn()
    {
        const string email = "rejected@example.test";
        using var first = Browser();
        using var firstSignIn = await SignInAsync(first, "sub-rejected", email);
        await TestUsers.RejectedAsync(email);
        using var browser = Browser();

        using var response = await SignInAsync(browser, "sub-rejected", email);

        response.Headers.Location!.OriginalString.ShouldBe("/sign-in?error=rejected&returnTo=%2Frecordings");
        await ShouldHaveNoSessionAsync(browser);
    }

    [Test]
    public async Task GoogleCallback_WhenEmailUnverified_ShouldNotSignIn()
    {
        using var browser = Browser();

        using var response = await SignInAsync(browser, "sub-unverified", "unverified@example.test", emailVerified: false);

        response.Headers.Location!.OriginalString.ShouldBe("/sign-in?error=unverified&returnTo=%2Frecordings");
        await ShouldHaveNoSessionAsync(browser);
    }

    [Test]
    public async Task GoogleCallback_WhenIdTokenInvalid_ShouldFail()
    {
        using var browser = Browser();

        using var response = await SignInAsync(browser, "sub-replay", "replay@example.test", nonce: "a-nonce-from-another-attempt");

        response.Headers.Location!.OriginalString.ShouldBe("/sign-in?error=failed&returnTo=%2Frecordings");
        await ShouldHaveNoSessionAsync(browser);
    }

    [Test]
    public async Task GoogleCallback_WhenAccessDenied_ShouldShowCancelled()
    {
        using var browser = Browser();
        var query = await StartAsync(browser, "%2Frecordings%2Fabc");

        using var response = await browser.GetAsync($"{GoogleSignInSetup.CALLBACK_PATH}?error=access_denied&state={Uri.EscapeDataString(query["state"].ToString())}");

        response.Headers.Location!.OriginalString.ShouldBe("/sign-in?error=cancelled&returnTo=%2Frecordings%2Fabc");
        await ShouldHaveNoSessionAsync(browser);
    }

    // Another browser's state (login CSRF): the state is genuine, but this browser has no correlation cookie for it.
    [Test]
    public async Task GoogleCallback_WhenStateFromAnotherBrowser_ShouldFail()
    {
        using var attacker = Browser();
        var query = await StartAsync(attacker);
        Provider.NextIdToken = Provider.Mint(CLIENT_ID, Clock.GetUtcNow(), "sub-attacker", "attacker@example.test", "A", true, query["nonce"].ToString());
        using var victim = Browser();

        using var response = await victim.GetAsync($"{GoogleSignInSetup.CALLBACK_PATH}?code=test-code&state={Uri.EscapeDataString(query["state"].ToString())}");

        response.Headers.Location!.OriginalString.ShouldStartWith("/sign-in?error=failed");
        await ShouldHaveNoSessionAsync(victim);
    }

    [Test]
    public async Task GoogleCallback_WhenPosted_ShouldFail()
    {
        using var browser = Browser();
        var query = await StartAsync(browser);
        Provider.NextIdToken = Provider.Mint(CLIENT_ID, Clock.GetUtcNow(), "sub-posted", "posted@example.test", "P", true, query["nonce"].ToString());

        using var response = await browser.PostAsync(
            GoogleSignInSetup.CALLBACK_PATH,
            new FormUrlEncodedContent(new Dictionary<string, string> { ["code"] = "test-code", ["state"] = query["state"].ToString() }));

        response.Headers.Location!.OriginalString.ShouldStartWith("/sign-in?error=failed");
        await ShouldHaveNoSessionAsync(browser);
    }

    // Each value is sent raw in the query string, so the app sees it URL-decoded once.
    [TestCase("https%3A%2F%2Fevil.example%2Frecordings")]
    [TestCase("http:evil.example")]
    [TestCase("evil.example")]
    [TestCase("//evil.example")]
    [TestCase("%2F%2Fevil.example")]
    [TestCase("/%5Cevil.example")]
    [TestCase("%2F%5Cevil.example")]
    [TestCase("%252F%252Fevil.example")]
    [TestCase("/%09/evil.example")]
    [TestCase("%2Fr%C3%A9cordings")]
    [TestCase("")]
    public async Task GoogleStart_WhenReturnToIsExternal_ShouldIgnoreIt(string rawReturnTo)
    {
        using var browser = Browser();

        using var response = await SignInAsync(browser, $"sub-external-{Guid.NewGuid():N}", $"external-{Guid.NewGuid():N}@example.test", rawReturnTo: rawReturnTo);

        response.Headers.Location!.OriginalString.ShouldBe("/");
        (await MeAsync(browser)).GetProperty("signedIn").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task GoogleStart_WhenReturnToLocalWithQuery_ShouldKeepItIntact()
    {
        const string returnTo = "/recordings?filter=plaud&page=2#top";
        using var browser = Browser();

        using var response = await SignInAsync(browser, "sub-local", "local@example.test", rawReturnTo: Uri.EscapeDataString(returnTo));

        response.Headers.Location!.OriginalString.ShouldBe(returnTo);
    }

    [Test]
    public async Task GoogleStart_WhenCalled_ShouldUseStateNoncePkceAndTheCallback()
    {
        using var browser = Browser();

        var query = await StartAsync(browser);

        query["client_id"].ToString().ShouldBe(CLIENT_ID);
        query["response_type"].ToString().ShouldBe("code");
        query["redirect_uri"].ToString().ShouldEndWith(GoogleSignInSetup.CALLBACK_PATH);
        query["scope"].ToString().Split(' ').ShouldBe(["openid", "profile", "email"], ignoreOrder: true);
        query["code_challenge_method"].ToString().ShouldBe("S256");
        query["state"].ToString().ShouldNotBeNullOrEmpty();
        query["nonce"].ToString().ShouldNotBeNullOrEmpty();
    }
}
