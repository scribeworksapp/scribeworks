using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

namespace ScribeWorks.WebApi.Tests.SignIn;

// GET /api/admin/sign-in/check in plain-header mode, with FakeProxyReader (identity from X-Fake-Proxy-Email).
[TestFixture]
public class SignInCheckTests : ProxyApiFixture
{
    private const string SESSION = "Your existing session (cookie), so this page still loads";

    protected override Dictionary<string, string?> MoreConfig => new() { ["SCRIBEWORKS_TRUSTED_PROXIES"] = "10.0.4.0/24" };

    [Test]
    public async Task SignInCheck_WhenAllPass_ShouldHaveNoProblem()
    {
        var body = await CheckAsync(FakeProxyReader.EMAIL_HEADER, ADMIN_EMAIL, TestRemoteAddress.HEADER, "10.0.4.12");

        body["problem"].ShouldBeNull();
        body["cameFrom"]!.GetValue<string>().ShouldBe("10.0.4.12 · a trusted proxy");
        body["cameFromTrusted"]!.GetValue<bool>().ShouldBeTrue();
        body["checks"]!.AsArray().Select(check => check!["outcome"]!.GetValue<string>()).ShouldAllBe(outcome => outcome == "passed");
        body["checks"]!.AsArray()[0]!["label"]!.GetValue<string>().ShouldBe("Email header");
    }

    [Test]
    public async Task SignInCheck_WhenSignedInByCookieOnly_ShouldSaySession()
    {
        using var client = await CookieClient();

        var body = await client.GetFromJsonAsync<JsonNode>("/api/admin/sign-in/check");

        body!["signedInBy"]!.GetValue<string>().ShouldBe(SESSION);
    }

    [Test]
    public async Task SignInCheck_WhenIdentityIsAnotherPerson_ShouldSaySession()
    {
        var body = await CheckAsync(FakeProxyReader.EMAIL_HEADER, "someone.else@example.test");

        body["signedInBy"]!.GetValue<string>().ShouldBe(SESSION);
    }

    [Test]
    public async Task SignInCheck_WhenIdentityIsThisPerson_ShouldSayProxySignIn()
    {
        var body = await CheckAsync(FakeProxyReader.EMAIL_HEADER, ADMIN_EMAIL.ToUpperInvariant());

        body["signedInBy"]!.GetValue<string>().ShouldBe("Your proxy sign-in");
    }

    [Test]
    public async Task SignInCheck_WhenHeaderMissing_ShouldNameTheProxy()
    {
        var body = await CheckAsync();

        body["problem"]!["title"]!.GetValue<string>().ShouldBe("No sign-in arrived from Company sign-in");
        body["problem"]!["advice"]!.GetValue<string>().ShouldContain(PROXY_EMAIL_HEADER);
    }

    [Test]
    public async Task SignInCheck_WhenPeerUnknown_ShouldSayUnknownAddress()
    {
        var body = await CheckAsync();

        body["cameFrom"]!.GetValue<string>().ShouldBe("Unknown address");
        body["cameFromTrusted"]!.GetValue<bool>().ShouldBeFalse();
    }

    private async Task<JsonNode> CheckAsync(params string[] headers)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/admin/sign-in/check");
        for (var i = 0; i < headers.Length; i += 2)
        {
            request.Headers.Add(headers[i], headers[i + 1]);
        }
        using var response = await Client.SendAsync(request);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!;
    }
}

// The same check with a reader that fails the peer.
[TestFixture]
public class SignInCheckPeerTests : ProxyApiFixture
{
    protected override bool UseFakeReader => false;

    protected override void MoreServices(IServiceCollection services)
    {
        services.RemoveAll<IProxyHeaderReader>();
        services.AddSingleton<IProxyHeaderReader, PeerFailingReader>();
    }

    [Test]
    public async Task SignInCheck_WhenFakeReaderFailsPeer_ShouldExplainTrustedProxies()
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/admin/sign-in/check");
        request.Headers.Add(TestRemoteAddress.HEADER, "172.18.0.1");
        using var response = await Client.SendAsync(request);
        var body = (await response.Content.ReadFromJsonAsync<JsonNode>())!;

        ContractShape.AssertMatches(body, "identity/sign-in-check.json");
        body["cameFromTrusted"]!.GetValue<bool>().ShouldBeFalse();
        body["cameFrom"]!.GetValue<string>().ShouldBe("172.18.0.1 · not in loopback");
        body["checks"]!.AsArray().Select(check => check!["outcome"]!.GetValue<string>()).ShouldBe(["failed", "not_checked", "not_checked"]);
        body["problem"]!["title"]!.GetValue<string>().ShouldBe("The email header came from an address that isn't trusted");
        body["problem"]!["advice"]!.GetValue<string>().ShouldContain("SCRIBEWORKS_TRUSTED_PROXIES");
    }
}
