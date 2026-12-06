using System.Net;

namespace ScribeWorks.WebApi.Tests.Live;

// Paths under /hubs that no hub answers.
[TestFixture]
public sealed class LiveHubRoutingTests : ApiTestFixture
{
    [Test]
    public async Task Hub_WhenUnknownPathUnderHubs_ShouldReturn404NotTheSpaShell()
    {
        var response = await Client.GetAsync("/hubs/nothing-here");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await response.Content.ReadAsStringAsync()).ShouldNotContain(TestAppFactory.SPA_SHELL);
    }
}
