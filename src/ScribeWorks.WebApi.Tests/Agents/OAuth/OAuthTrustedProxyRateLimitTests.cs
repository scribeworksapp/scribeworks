using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Agents.OAuth.Registration;
using ScribeWorks.WebApi.Features.Agents.OAuth.Token;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Tests.Agents.OAuth.Token;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

namespace ScribeWorks.WebApi.Tests.Agents.OAuth;

// POST /oauth/token and /oauth/register rate limits use Connection.RemoteIpAddress. With SCRIBEWORKS_TRUSTED_PROXIES listing
// the peer, that address is each X-Forwarded-For client; without it, X-Forwarded-For is ignored.
[TestFixture]
public class OAuthTrustedProxyRateLimitTests : OAuthWireFixture
{
    private const string TRUSTED_PEER = "10.0.0.1";

    private const string UNTRUSTED_PEER = "203.0.113.9";

    private const string CLIENT_A = "198.51.100.1";

    private const string CLIENT_B = "198.51.100.2";

    private const string LOOPBACK_REDIRECT = "http://127.0.0.1:33418/callback";

    private static readonly object RegistrationBody = new { client_name = "Claude", redirect_uris = new[] { LOOPBACK_REDIRECT } };

    protected override Dictionary<string, string?> ExtraConfig => new(base.ExtraConfig)
    {
        [TrustedProxiesSetup.CONFIG_KEY] = "10.0.0.0/8",
    };

    protected override Action<IServiceCollection>? ConfigureTestServices => TestRemoteAddress.AddTo;

    [Test]
    public async Task Token_WhenTrustedProxyAndTwoForwardedClients_ShouldKeepSeparateBudgets()
    {
        for (var i = 0; i < TokenLimiter.PER_MINUTE; i++)
        {
            (await TokenFromAsync(TRUSTED_PEER, CLIENT_A)).StatusCode.ShouldNotBe(HttpStatusCode.TooManyRequests, $"client A request {i + 1}");
        }

        var refusedA = await TokenFromAsync(TRUSTED_PEER, CLIENT_A);
        var stillAllowedB = await TokenFromAsync(TRUSTED_PEER, CLIENT_B);

        refusedA.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
        stillAllowedB.StatusCode.ShouldNotBe(HttpStatusCode.TooManyRequests);
    }

    [Test]
    public async Task Token_WhenPeerIsNotTrusted_ShouldShareBudgetAcrossForwardedClients()
    {
        for (var i = 0; i < TokenLimiter.PER_MINUTE; i++)
        {
            var client = i % 2 == 0 ? CLIENT_A : CLIENT_B;
            (await TokenFromAsync(UNTRUSTED_PEER, client)).StatusCode.ShouldNotBe(HttpStatusCode.TooManyRequests, $"request {i + 1}");
        }

        var refused = await TokenFromAsync(UNTRUSTED_PEER, CLIENT_A);

        refused.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
    }

    [Test]
    public async Task Register_WhenTrustedProxyAndTwoForwardedClients_ShouldKeepSeparateBudgets()
    {
        for (var i = 0; i < RegistrationLimiter.PER_MINUTE; i++)
        {
            (await RegisterFromAsync(TRUSTED_PEER, CLIENT_A)).StatusCode.ShouldBe(HttpStatusCode.Created, $"client A request {i + 1}");
        }

        var refusedA = await RegisterFromAsync(TRUSTED_PEER, CLIENT_A);
        var stillAllowedB = await RegisterFromAsync(TRUSTED_PEER, CLIENT_B);

        refusedA.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
        stillAllowedB.StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    [Test]
    public async Task Register_WhenPeerIsNotTrusted_ShouldShareBudgetAcrossForwardedClients()
    {
        for (var i = 0; i < RegistrationLimiter.PER_MINUTE; i++)
        {
            var client = i % 2 == 0 ? CLIENT_A : CLIENT_B;
            (await RegisterFromAsync(UNTRUSTED_PEER, client)).StatusCode.ShouldBe(HttpStatusCode.Created, $"request {i + 1}");
        }

        var refused = await RegisterFromAsync(UNTRUSTED_PEER, CLIENT_B);

        refused.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
    }

    private Task<HttpResponseMessage> TokenFromAsync(string peer, string forwardedFor)
        => SendAnonymousAsync(
            HttpMethod.Post,
            "/oauth/token",
            peer,
            forwardedFor,
            new FormUrlEncodedContent(
            [
                new KeyValuePair<string, string>("grant_type", "authorization_code"),
                new KeyValuePair<string, string>("code", "not-a-code"),
                new KeyValuePair<string, string>("client_id", "not-a-client"),
                new KeyValuePair<string, string>("redirect_uri", REDIRECT),
                new KeyValuePair<string, string>("code_verifier", VERIFIER),
                new KeyValuePair<string, string>("resource", McpUrl),
            ]));

    private Task<HttpResponseMessage> RegisterFromAsync(string peer, string forwardedFor)
        => SendAnonymousAsync(HttpMethod.Post, "/oauth/register", peer, forwardedFor, JsonContent.Create(RegistrationBody));

    private Task<HttpResponseMessage> SendAnonymousAsync(HttpMethod method, string path, string peer, string forwardedFor, HttpContent content)
    {
        var request = new HttpRequestMessage(method, path) { Content = content };
        request.Headers.Add(TestRemoteAddress.HEADER, peer);
        request.Headers.Add("X-Forwarded-For", forwardedFor);
        return AnonymousClient.SendAsync(request);
    }
}