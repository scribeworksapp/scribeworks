using System.Net;

namespace ScribeWorks.WebApi.Tests.DeviceSessions;

// Its own fixture: the limiter's budget is per app, and this test spends all of it.
[TestFixture]
public class ExchangeRateLimitTests : DeviceSignInFixture
{
    [Test]
    public async Task Exchange_WhenTooMany_ShouldReturn429()
    {
        var statuses = new List<HttpStatusCode>();
        for (var attempt = 0; attempt < 11; attempt++)
        {
            statuses.Add((await PostExchange(AnonymousClient, "unknown-code", NewPkce().Verifier)).StatusCode);
        }

        statuses.Take(10).ShouldAllBe(status => status == HttpStatusCode.BadRequest);
        statuses[10].ShouldBe(HttpStatusCode.TooManyRequests);
    }

    [Test]
    public async Task Exchange_WhenWindowPasses_ShouldAllowAgain()
    {
        for (var attempt = 0; attempt < 11; attempt++)
        {
            await PostExchange(AnonymousClient, "unknown-code", NewPkce().Verifier);
        }
        Clock.Advance(TimeSpan.FromMinutes(1));

        var response = await PostExchange(AnonymousClient, "unknown-code", NewPkce().Verifier);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }
}
