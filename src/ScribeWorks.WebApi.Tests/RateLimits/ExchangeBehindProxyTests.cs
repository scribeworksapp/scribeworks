using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

namespace ScribeWorks.WebApi.Tests.RateLimits;

// The anonymous code exchange is limited per client. Behind a trusted proxy the client is the X-Forwarded-For address, so one
// caller spending its budget leaves the others theirs; from an untrusted peer X-Forwarded-For buys no new budget.
[TestFixture]
public class ExchangeBehindProxyTests : ProxyApiFixture
{
    private const string PROXY = "10.0.4.12";

    private const int BUDGET = 10;

    protected override Dictionary<string, string?> MoreConfig => new() { [TrustedProxiesSetup.CONFIG_KEY] = "10.0.4.0/24" };

    [Test]
    public async Task Exchange_BehindTrustedProxy_ShouldLimitPerClient()
    {
        (await ExchangeAllAsync(PROXY, "198.51.100.1", BUDGET + 1)).ShouldBe(BudgetThenRefused());

        (await ExchangeAllAsync(PROXY, "198.51.100.2", BUDGET + 1)).ShouldBe(BudgetThenRefused());
    }

    [Test]
    public async Task Exchange_WhenPeerIsNotTrusted_ShouldIgnoreForwardedFor()
    {
        var statuses = new List<HttpStatusCode>();
        for (var attempt = 1; attempt <= BUDGET + 1; attempt++)
        {
            statuses.Add(await ExchangeAsync("172.18.0.1", $"198.51.100.{attempt}"));
        }

        statuses.ShouldBe(BudgetThenRefused());
    }

    private static List<HttpStatusCode> BudgetThenRefused()
        => [.. Enumerable.Repeat(HttpStatusCode.BadRequest, BUDGET), HttpStatusCode.TooManyRequests];

    private async Task<List<HttpStatusCode>> ExchangeAllAsync(string peer, string client, int count)
    {
        var statuses = new List<HttpStatusCode>();
        for (var attempt = 0; attempt < count; attempt++)
        {
            statuses.Add(await ExchangeAsync(peer, client));
        }
        return statuses;
    }

    private async Task<HttpStatusCode> ExchangeAsync(string peer, string forwardedFor)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/device-sessions/exchange")
        {
            Content = JsonContent.Create(new { code = "unknown-code", verifier = "unknown-verifier" }),
        };
        request.Headers.Add(TestRemoteAddress.HEADER, peer);
        request.Headers.Add("X-Forwarded-For", forwardedFor);
        using var response = await AnonymousClient.SendAsync(request);
        return response.StatusCode;
    }
}
