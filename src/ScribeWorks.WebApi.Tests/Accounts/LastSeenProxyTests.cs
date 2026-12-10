using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

namespace ScribeWorks.WebApi.Tests.Accounts;

// D31: each proxy request signs in through SignInThroughProxyAsync, so an Approved person is seen; a Pending one is not.
[TestFixture]
public class LastSeenProxyTests : ProxyApiFixture
{
    protected override Dictionary<string, string?> MoreConfig => new() { ["SCRIBEWORKS_AUTH_PROXY_REQUIRE_APPROVAL"] = "true" };

    [Test]
    public async Task ProxyRequest_ShouldTouch()
    {
        const string email = "seen.proxy@example.test";
        await TestUsers.ApprovedAsync(email);
        await LastSeenRead.ClearAsync(this, email);
        using var client = ProxyClient(email);

        using var response = await client.GetAsync("/api/probes/ping");

        (await LastSeenRead.OfAsync(this, email)).ShouldBe(Clock.GetUtcNow());
    }

    [Test]
    public async Task ProxyRequest_WhenPending_ShouldNotTouch()
    {
        const string email = "seen.proxy.pending@example.test";
        using var client = ProxyClient(email);

        using var response = await client.GetAsync("/api/me");

        (await LastSeenRead.OfAsync(this, email)).ShouldBeNull();
    }
}
