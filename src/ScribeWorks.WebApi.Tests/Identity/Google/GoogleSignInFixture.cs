using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Primitives;
using ScribeWorks.WebApi.Infrastructure.Identity.Google;

namespace ScribeWorks.WebApi.Tests.Identity.Google;

// An app with sign-in with Google set up, whose "google-sign-in" client reaches a TestIdentityProvider instead of Google.
// Each test signs in through a browser of its own: a client with its own cookie jar that does not follow redirects, which
// goes to /api/auth/google, "comes back" from Google to the callback with the state the app gave it, and keeps the session
// cookie. The fixture's own host already has its admin (ApiTestFixture signs one in), so a test about the first admin
// builds a host of its own with NewHost.
public abstract class GoogleSignInFixture : ApiTestFixture
{
    protected const string CLIENT_ID = "test-client.apps.example";
    protected const string CLIENT_SECRET = "test-client-secret";

    protected TestIdentityProvider Provider { get; } = new();

    // The app stamps the sign-in cookies' expiry from the pinned clock, and the browser's cookie jar judges them against the
    // real one, so the clock starts at the real time: a cookie stamped in the past would be dropped before the callback.
    protected GoogleSignInFixture() => Clock.SetUtcNow(TimeProvider.System.GetUtcNow());

    protected override Dictionary<string, string?> ExtraConfig => GoogleConfig;

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new()
    {
        [GoogleSignInSetup.HTTP_CLIENT_NAME] = Provider,
    };

    private static Dictionary<string, string?> GoogleConfig => new()
    {
        [GoogleSignInSettings.CLIENT_ID_KEY] = CLIENT_ID,
        [GoogleSignInSettings.CLIENT_SECRET_KEY] = CLIENT_SECRET,
    };

    [OneTimeTearDown]
    public void DisposeProvider() => Provider.Dispose();

    protected HttpClient Browser() => BrowserOn(Factory);

    protected static HttpClient BrowserOn(WebApplicationFactory<ApiMarker> factory)
        => factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

    // A second host with its own empty database whose admin email is adminEmail.
    protected WebApplicationFactory<ApiMarker> NewHost(string adminEmail, string dbPath)
        => TestAppFactory.Create(dbPath, adminEmail, Clock, GoogleConfig, NamedHandlers);

    // GET /api/auth/google, which must send the browser to Google. Returns the query of that redirect.
    protected static async Task<Dictionary<string, StringValues>> StartAsync(HttpClient browser, string rawReturnTo = "%2Frecordings")
    {
        using var start = await browser.GetAsync($"/api/auth/google?returnTo={rawReturnTo}");
        start.StatusCode.ShouldBe(HttpStatusCode.Found);
        start.Headers.Location!.GetLeftPart(UriPartial.Path).ShouldBe(TestIdentityProvider.AUTHORIZATION_ENDPOINT);
        return QueryHelpers.ParseQuery(start.Headers.Location.Query);
    }

    // The whole trip: start, Google answers the code exchange with an ID token for this person (carrying this attempt's
    // nonce unless a test says otherwise), and the browser returns to the callback. Returns the callback's response.
    protected async Task<HttpResponseMessage> SignInAsync(
        HttpClient browser,
        string subject,
        string email,
        string? name = "Test Person",
        bool emailVerified = true,
        string rawReturnTo = "%2Frecordings",
        string? nonce = null,
        string? picture = null)
    {
        var query = await StartAsync(browser, rawReturnTo);
        Provider.NextIdToken = Provider.Mint(CLIENT_ID, Clock.GetUtcNow(), subject, email, name, emailVerified, nonce ?? query["nonce"].ToString(), picture);
        return await browser.GetAsync($"{GoogleSignInSetup.CALLBACK_PATH}?code=test-code&state={Uri.EscapeDataString(query["state"].ToString())}");
    }

    // The whole trip started from an invite link: GET /api/auth/google?returnTo=%2F&invite=<rawInvite>, Google vouches for this
    // verified email, and the browser returns to the callback. Returns the callback's response.
    protected async Task<HttpResponseMessage> SignInWithInviteAsync(HttpClient browser, string subject, string email, string rawInvite, string? name = "Invited Person")
    {
        var query = await StartWithInviteAsync(browser, rawInvite);
        Provider.NextIdToken = Provider.Mint(CLIENT_ID, Clock.GetUtcNow(), subject, email, name, true, query["nonce"].ToString());
        return await browser.GetAsync($"{GoogleSignInSetup.CALLBACK_PATH}?code=test-code&state={Uri.EscapeDataString(query["state"].ToString())}");
    }

    // GET /api/auth/google?returnTo=%2F&invite=<rawInvite>, which must send the browser to Google. Returns that redirect's query.
    protected static async Task<Dictionary<string, StringValues>> StartWithInviteAsync(HttpClient browser, string rawInvite)
    {
        using var start = await browser.GetAsync($"/api/auth/google?returnTo=%2F&invite={rawInvite}");
        start.StatusCode.ShouldBe(HttpStatusCode.Found);
        return QueryHelpers.ParseQuery(start.Headers.Location!.Query);
    }

    // Accepts the invite behind this link as the person with this email, the way a person does.
    protected async Task AcceptInviteAsync(System.Text.Json.Nodes.JsonNode link)
    {
        using var browser = Browser();
        using var response = await SignInWithInviteAsync(browser, "sub-" + link["email"]!.GetValue<string>(), link["email"]!.GetValue<string>(), ScribeWorks.WebApi.Tests.Auth.InviteHelpers.TokenOf(link));
        response.Headers.Location!.OriginalString.ShouldBe("/");
    }

    protected static async Task<JsonElement> MeAsync(HttpClient browser)
    {
        using var me = await browser.GetAsync("/api/me");
        me.StatusCode.ShouldBe(HttpStatusCode.OK);
        return JsonDocument.Parse(await me.Content.ReadAsStringAsync()).RootElement.Clone();
    }

    protected static async Task ShouldHaveNoSessionAsync(HttpClient browser)
        => (await MeAsync(browser)).GetProperty("signedIn").GetBoolean().ShouldBeFalse();
}
