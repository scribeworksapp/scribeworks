using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Infrastructure.Identity.Password;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

namespace ScribeWorks.WebApi.Tests.Identity.Password;

// An app with the review account on (SCRIBEWORKS_TEST_USER_EMAIL and SCRIBEWORKS_TEST_USER_PASSWORD). Each test signs in
// through a browser of its own: a client with its own cookie jar, which does not follow redirects, and its own remote
// address, so the per-caller limit of one test never touches another.
public abstract class PasswordSignInFixture : ApiTestFixture
{
    protected const string REVIEW_EMAIL = "app.review@example.test";
    protected const string REVIEW_PASSWORD = "correct horse battery staple";

    private static int _nextAddress;

    // The app stamps the session cookie's expiry from the pinned clock, and the browser's cookie jar judges it against the
    // real one, so the clock starts at the real time.
    protected PasswordSignInFixture() => Clock.SetUtcNow(TimeProvider.System.GetUtcNow());

    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [TestAccountSettings.EMAIL_KEY] = "  App.Review@Example.test ",
        [TestAccountSettings.PASSWORD_KEY] = REVIEW_PASSWORD,
    };

    protected override Action<IServiceCollection>? ConfigureTestServices => TestRemoteAddress.AddTo;

    protected HttpClient Browser()
    {
        var client = Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        var address = Interlocked.Increment(ref _nextAddress);
        client.DefaultRequestHeaders.Add(TestRemoteAddress.HEADER, $"10.20.{address / 250}.{address % 250 + 1}");
        return client;
    }

    protected static Task<HttpResponseMessage> PostPasswordAsync(HttpClient browser, string? email, string? password, string? returnTo = "/recordings")
        => browser.PostAsJsonAsync("/api/auth/password", new { email, password, returnTo });

    protected static async Task<JsonElement> MeAsync(HttpClient browser)
    {
        using var me = await browser.GetAsync("/api/me");
        return JsonDocument.Parse(await me.Content.ReadAsStringAsync()).RootElement.Clone();
    }
}
