using System.Net;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy;

// The stubs keep everything working with proxy sign-in on: a cookie session still authenticates, and a proxy identity alone
// signs nobody in until the real handler lands.
[TestFixture]
public class ProxyFixtureTests : ProxyApiFixture
{
    [Test]
    public async Task ProxyApiFixture_WhenNoIdentity_ShouldStillServeCookieSessions()
    {
        using var client = await CookieClient();

        var response = await client.GetAsync("/api/me");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task ProxyApiFixture_WhenSignedOut_ShouldAnswerNotSignedIn()
    {
        var response = await AnonymousClient.GetAsync("/api/probes/ping");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }
}
