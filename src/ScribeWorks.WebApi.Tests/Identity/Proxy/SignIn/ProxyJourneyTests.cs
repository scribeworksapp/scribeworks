using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy.Token;
using ScribeWorks.WebApi.Tests.Dtos;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit.Token;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Token.Reader;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy.SignIn;

// HTTP journeys with the real proxy header and token readers (FakeProxyReader off), adapted from SlideWorks.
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
        using var ignored = await untrusted.GetAsync("/api/me");
        using var me = await untrusted.GetAsync("/api/me");

        ignored.Headers.Contains("Set-Cookie").ShouldBeFalse();
        me.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await me.Content.ReadFromJsonAsync<MeDto>())!.SignedIn.ShouldBeFalse();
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

[TestFixture]
public class ProxyTokenKeyJourneyTests : ProxyApiFixture
{
    private readonly RecordingProxyTokenVerifier _verifier = new();

    private readonly TestProxySigningKeys _keys = new();

    protected override ProxySignInMode ProxyMode => ProxySignInMode.Token;

    protected override bool UseFakeReader => false;

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new() { [ProxyHttpClients.KEYS_CLIENT] = _keys };

    protected override void MoreServices(IServiceCollection services)
        => services.Replace(ServiceDescriptor.Singleton<IProxyTokenVerifier>(_verifier));

    [OneTimeTearDown]
    public void DisposeKeys() => _keys.Dispose();

    [SetUp]
    public void ResetKeys() => _keys.Reset();

    [Test]
    public async Task Journey_WhenReaderAsksForKeys_ShouldPassThemToTheVerifier()
    {
        _keys.SetDefaultKids(RecordingProxyTokenVerifier.ExpectedKid);
        var token = _keys.MintToken(RecordingProxyTokenVerifier.ExpectedKid, Clock.GetUtcNow());
        using var client = Factory.CreateClient();
        client.DefaultRequestHeaders.Add(PROXY_TOKEN_HEADER, token);

        using var me = await client.GetAsync("/api/me");

        me.StatusCode.ShouldBe(HttpStatusCode.OK);
        var keys = _verifier.LastKeys;
        keys.ShouldNotBeNull();
        keys.Keys.Select(key => key.KeyId).ShouldContain(RecordingProxyTokenVerifier.ExpectedKid);
        (await me.Content.ReadFromJsonAsync<MeDto>())!.Email.ShouldBe(RecordingProxyTokenVerifier.FixedEmail);
    }

    private sealed class RecordingProxyTokenVerifier : IProxyTokenVerifier
    {
        public const string ExpectedKid = "journey-key";

        public const string FixedEmail = "journey@example.test";

        public ProxyKeySet? LastKeys { get; private set; }

        public Task<ProxyRead> VerifyAsync(string token, ProxyKeySet keys, CancellationToken ct)
        {
            LastKeys = keys;
            return Task.FromResult(new ProxyRead(new ProxyIdentity(FixedEmail, "Journey User"), []));
        }
    }
}

[TestFixture]
public class ProxyTokenSignedJourneyTests : TokenReaderFixture
{
    [Test]
    public async Task Journey_WhenTokenIsSigned_ShouldIssueSession()
    {
        var email = $"journey-{Guid.NewGuid():N}@example.test";
        var token = Mint(email: email, name: "Journey User");
        using var client = Factory.CreateClient();
        client.DefaultRequestHeaders.Add(PROXY_TOKEN_HEADER, token);

        using var me = await client.GetAsync("/api/me");

        me.StatusCode.ShouldBe(HttpStatusCode.OK);
        me.Headers.GetValues("Set-Cookie").ShouldContain(c => c.StartsWith($"{AuthSetup.SESSION_COOKIE}=", StringComparison.Ordinal) && !c.StartsWith($"{AuthSetup.SESSION_COOKIE}=;", StringComparison.Ordinal));
        (await me.Content.ReadFromJsonAsync<MeDto>())!.Email.ShouldBe(email);
    }
}