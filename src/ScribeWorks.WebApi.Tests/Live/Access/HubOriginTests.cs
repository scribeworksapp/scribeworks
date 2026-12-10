using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Live.Access;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.DeviceSessions;

namespace ScribeWorks.WebApi.Tests.Live.Access;

// Contract L3's edges that need no socket, once rather than per transport: how an Origin is compared with ScribeWorks' own
// (SCR-342 D4) on the hub's negotiate request, and that /api never reads the access_token query.
public sealed class HubOriginTests : DeviceSignInFixture
{
    private const string NEGOTIATE = LiveHub.PATH + "/negotiate?negotiateVersion=1";

    private readonly HubOriginWarnings _warnings = new();

    protected override Action<IServiceCollection>? ConfigureTestServices
        => services => services.AddSingleton<ILogger<HubOriginGuard>>(_warnings);

    [Test]
    public async Task Negotiate_WhenOriginIsNull_ShouldBe403()
    {
        var response = await NegotiateAsync(Factory, "null");

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await ErrorOf(response)).ShouldBe(HubOriginGuard.CROSS_SITE);
    }

    [Test]
    public async Task Negotiate_WhenOriginHasTheDefaultPortWrittenOut_ShouldConnect()
    {
        var response = await NegotiateAsync(Factory, "http://localhost:80");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Negotiate_WhenPublicUrlHasAPath_ShouldCompareOriginOnly()
    {
        await using var publicHost = WithPublicUrl("https://scribe.example.test/app/");

        (await NegotiateAsync(publicHost, "https://scribe.example.test")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await NegotiateAsync(publicHost, "https://scribe.example.test:443")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await NegotiateAsync(publicHost, "https://app.scribe.example.test")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Negotiate_WhenSchemeDiffers_ShouldBe403()
    {
        await using var publicHost = WithPublicUrl("https://scribe.example.test");

        (await NegotiateAsync(Factory, "https://localhost")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await NegotiateAsync(publicHost, "http://scribe.example.test")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Negotiate_WhenOriginIsAnExtraPublicUrl_ShouldConnect()
    {
        await using var host = WithUrls("https://scribe.example.test", "https://phone.scribe.example.test/");

        (await NegotiateAsync(host, "https://phone.scribe.example.test")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await NegotiateAsync(host, "https://phone.scribe.example.test:443")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await NegotiateAsync(host, "https://other.example.test")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Negotiate_WhenPublicUrlDoesNotParse_ShouldIgnoreExtraPublicUrls()
    {
        await using var host = WithUrls("scribe.example.test", "https://phone.scribe.example.test");

        (await NegotiateAsync(host, "https://phone.scribe.example.test")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Negotiate_WhenPublicUrlDoesNotParse_ShouldBe403AndWarnOnce()
    {
        await using var publicHost = WithPublicUrl("scribe.example.test");

        (await NegotiateAsync(publicHost, "https://scribe.example.test")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await NegotiateAsync(publicHost, "http://localhost")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);

        _warnings.Messages.Count(m => m.Contains(DeviceSignIn.PUBLIC_URL_SETTING, StringComparison.Ordinal)).ShouldBe(1);
    }

    [Test]
    public async Task Api_WhenAccessTokenQuery_ShouldBe401()
    {
        var email = await TestUsers.ApprovedAsync("api-query-phone@example.test");
        using var person = ClientFor(email);
        var secret = SecretOf(await SignInPhoneAsync(person));
        using var phone = PhoneWith(secret);
        (await phone.GetAsync("/api/probes/whoami")).StatusCode.ShouldBe(HttpStatusCode.OK);

        var response = await AnonymousClient.GetAsync($"/api/probes/whoami?{DeviceBearer.ACCESS_TOKEN_QUERY}={Uri.EscapeDataString(secret)}");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await ErrorOf(response)).ShouldBe(AuthSetup.NOT_SIGNED_IN);
    }

    private WebApplicationFactory<ApiMarker> WithPublicUrl(string publicUrl) => WithUrls(publicUrl, extra: null);

    private WebApplicationFactory<ApiMarker> WithUrls(string publicUrl, string? extra)
        => Factory.WithWebHostBuilder(builder => builder.ConfigureAppConfiguration((_, config)
            => config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                [DeviceSignIn.PUBLIC_URL_SETTING] = publicUrl,
                [PublicOrigins.EXTRA_URLS_SETTING] = extra,
            })));

    // The hub's negotiate request as the bootstrap admin's browser, with this Origin.
    private static async Task<HttpResponseMessage> NegotiateAsync(WebApplicationFactory<ApiMarker> host, string origin)
    {
        using var client = host.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, NEGOTIATE);
        request.Headers.Add(TestAuthHandler.HEADER, ADMIN_EMAIL);
        request.Headers.TryAddWithoutValidation("Origin", origin);
        return await client.SendAsync(request);
    }
}
