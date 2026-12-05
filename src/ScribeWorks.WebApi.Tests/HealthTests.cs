using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Tests.Dtos;

namespace ScribeWorks.WebApi.Tests;

[TestFixture]
public class HealthTests : ApiTestFixture
{
    [Test]
    public async Task Health_WhenCalledAnonymously_Returns200WithVersion()
    {
        using var anonymous = Factory.CreateClient();

        var response = await anonymous.GetAsync("/health");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await response.Content.ReadFromJsonAsync<HealthDto>();
        body!.Status.ShouldBe("ok");
        body.Version.ShouldNotBeEmpty();
    }

    [Test]
    public async Task Health_WhenAnonymous_ShouldReturnOk()
    {
        var response = await AnonymousClient.GetAsync("/health");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task SpaShell_WhenAnonymous_ShouldServeIndex()
    {
        var response = await AnonymousClient.GetAsync("/recordings/some-client-side-route");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadAsStringAsync()).ShouldBe(TestAppFactory.SPA_SHELL);
    }

    [Test]
    public async Task UnknownApiRoute_WhenAnonymous_ShouldReturn401()
    {
        var response = await AnonymousClient.GetAsync("/api/does-not-exist");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task UnknownApiRoute_WhenRequested_Returns404RatherThanTheSpaShell()
    {
        var response = await Client.GetAsync("/api/does-not-exist");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
