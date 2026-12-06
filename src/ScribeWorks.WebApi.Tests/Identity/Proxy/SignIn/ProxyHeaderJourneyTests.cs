using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Tests.Dtos;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy.SignIn;

// HTTP journeys with the real proxy header reader (FakeProxyReader off), adapted from SlideWorks.
[TestFixture]
public class ProxyHeaderJourneyTests : ProxyApiFixture
{
    private const string NAME_HEADER = "X-Auth-Request-User";

    private const string LOOPBACK_PEER = "127.0.0.1";

    private const string UNTRUSTED_PEER = "172.18.0.1";

    protected override bool UseFakeReader => false;

    protected override Dictionary<string, string?> MoreConfig => new()
    {
        [ProxySignInSettings.NAME_HEADER_KEY] = NAME_HEADER,
        [TrustedProxiesSetup.CONFIG_KEY] = "10.0.4.0/24",
    };

    [Test]
    public async Task Journey_WhenHeaderModeAndLoopback_ShouldIssueSession()
    {
        var email = NewEmail();
        using var client = HeaderClient(LOOPBACK_PEER, email, "Journey User");

        using var meResponse = await client.GetAsync("/api/me");

        meResponse.StatusCode.ShouldBe(HttpStatusCode.OK);
        meResponse.Headers.GetValues("Set-Cookie").ShouldContain(c => c.StartsWith($"{AuthSetup.SESSION_COOKIE}=", StringComparison.Ordinal) && !c.StartsWith($"{AuthSetup.SESSION_COOKIE}=;", StringComparison.Ordinal));
        (await meResponse.Content.ReadFromJsonAsync<MeDto>())!.Email.ShouldBe(email);
    }

    [Test]
    public async Task Journey_WhenSecondRequestIsFromUntrustedPeer_ShouldCreateNobody()
    {
        var email = NewEmail();
        using var trusted = HeaderClient(LOOPBACK_PEER, email, "First Arrival");
        using var signedIn = await trusted.GetAsync("/api/me");
        signedIn.Headers.GetValues("Set-Cookie").ShouldContain(c => c.StartsWith($"{AuthSetup.SESSION_COOKIE}=", StringComparison.Ordinal));
        (await CountUsersWithEmailAsync(email)).ShouldBe(1);

        using var untrusted = HeaderClient(UNTRUSTED_PEER, email, "Should Not Arrive");
        using var response = await untrusted.GetAsync("/api/me");

        response.Headers.Contains("Set-Cookie").ShouldBeFalse();
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadFromJsonAsync<MeDto>())!.SignedIn.ShouldBeFalse();
        (await CountUsersWithEmailAsync(email)).ShouldBe(1);
    }

    private HttpClient HeaderClient(string peer, string email, string? name = null)
    {
        var client = Factory.CreateClient();
        client.DefaultRequestHeaders.Add(TestRemoteAddress.HEADER, peer);
        client.DefaultRequestHeaders.Add(PROXY_EMAIL_HEADER, email);
        if (name != null)
        {
            client.DefaultRequestHeaders.Add(NAME_HEADER, name);
        }
        return client;
    }

    private static string NewEmail() => $"journey-{Guid.NewGuid():N}@example.test";

    private async Task<int> CountUsersWithEmailAsync(string email)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Users.CountAsync(user => user.Email == email);
    }
}