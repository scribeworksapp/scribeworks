using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Tests.Agents.Contracts.Doubles;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Agents.Contracts;

[TestFixture]
public class AgentsHttpContractTests : AgentsHttpFixture
{
    [Test]
    public async Task AgentsHttp_GetAgents_ShouldServeGoldenShape()
    {
        var response = await Client.GetAsync("/api/agents");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await JsonOf(response), "agents/agents-page.json");
    }

    [Test]
    public async Task AgentsHttpGetAgents_WithDeviceBearer_ShouldBeAllowed()
    {
        using var phone = PhoneWith(SecretOf(await SignInPhoneAsync(Client)));

        var response = await phone.GetAsync("/api/agents");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await JsonOf(response), "agents/agents-page.json");
    }

    [Test]
    public async Task AgentsHttpGetAgents_WhenSignedOut_Should401()
    {
        var response = await AnonymousClient.GetAsync("/api/agents");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task AgentsHttp_DeleteAgent_ShouldBeNoContent()
    {
        var response = await Client.DeleteAsync($"/api/agents/{Guid.NewGuid()}");

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
    }

    [Test]
    public async Task AgentsHttpDeleteAgent_WhenServiceSaysNotFound_Should404NotFound()
    {
        var response = await Client.DeleteAsync($"/api/agents/{GoldenAgentsPage.UnknownId}");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        var body = await JsonOf(response);
        ContractShape.AssertMatches(body, "agents/error-not-found.json");
        body["error"]!.GetValue<string>().ShouldBe("not_found");
    }

    [Test]
    public async Task AgentsHttp_GetActivity_ShouldServeGoldenShape()
    {
        var response = await Client.GetAsync($"/api/agents/activity?agent={Guid.NewGuid()}&before=abc");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await JsonOf(response);
        ContractShape.AssertMatches(body, "agents/activity-page.json");
        body["rows"]!.AsArray().Select(row => row!["result"]!.GetValue<string>())
            .ShouldBe(["notFound", "ok", "notAllowed", "failed"]);
    }

    [Test]
    public async Task AgentsHttpPutAdminAgents_WhenNotAdmin_Should403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("agents-member@example.test"));

        var response = await member.PutAsJsonAsync("/api/admin/agents", new { enabled = false });

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task AgentsHttpPutAdminAgents_WhenAdmin_ShouldServeGoldenShape()
    {
        var response = await Client.PutAsJsonAsync("/api/admin/agents", new { enabled = false });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await JsonOf(response), "agents/agents-page.json");
    }

    [Test]
    public async Task AgentsHttpPutAdminAgents_WhenEnabledMissing_Should400()
    {
        var response = await Client.PutAsJsonAsync("/api/admin/agents", new { });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }
}
