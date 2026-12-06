using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Agents.Contracts;

[TestFixture]
public class ConsentHttpContractTests : AgentsHttpFixture
{
    private static readonly object Allow = new { allow = true, rename = true };

    [TestCase("ready", "agents/consent-ready.json")]
    [TestCase("signIn", "agents/consent-sign-in.json")]
    [TestCase("waiting", "agents/consent-waiting.json")]
    [TestCase("agentsOff", "agents/consent-agents-off.json")]
    [TestCase("gone", "agents/consent-gone.json")]
    public async Task ConsentHttpGet_WhenSignedOut_ShouldBeAllowed(string requestId, string golden)
    {
        var response = await AnonymousClient.GetAsync($"/api/oauth/consent/{requestId}");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await JsonOf(response);
        ContractShape.AssertMatches(body, golden);
        body["state"]!.GetValue<string>().ShouldBe(requestId);
    }

    [Test]
    public async Task ConsentHttpPost_WhenPending_Should403()
    {
        using var pending = ClientFor(await TestUsers.PendingAsync("consent-pending@example.test"));

        var response = await pending.PostAsJsonAsync("/api/oauth/consent/ready", Allow);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task ConsentHttpPost_WhenSignedOut_Should401()
    {
        var response = await AnonymousClient.PostAsJsonAsync("/api/oauth/consent/ready", Allow);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task ConsentHttp_Post_ShouldServeDecisionGoldenShape()
    {
        var response = await Client.PostAsJsonAsync("/api/oauth/consent/ready", Allow);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await JsonOf(response), "agents/consent-decision.json");
    }

    [Test]
    public async Task ConsentHttpPost_WhenDenying_ShouldNotNeedRename()
    {
        var response = await Client.PostAsJsonAsync("/api/oauth/consent/ready", new { allow = false });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task ConsentHttpPost_WhenAllowMissing_Should400()
    {
        var response = await Client.PostAsJsonAsync("/api/oauth/consent/ready", new { rename = true });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task ConsentHttpPost_WhenServiceSaysGone_Should404ConsentGone()
    {
        var response = await Client.PostAsJsonAsync("/api/oauth/consent/gone", Allow);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        var body = await JsonOf(response);
        ContractShape.AssertMatches(body, "agents/error-consent-gone.json");
        body["error"]!.GetValue<string>().ShouldBe("consent_gone");
    }

    [Test]
    public async Task ConsentHttpPost_WhenServiceSaysOff_Should409AgentsOff()
    {
        var response = await Client.PostAsJsonAsync("/api/oauth/consent/off", Allow);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        var body = await JsonOf(response);
        ContractShape.AssertMatches(body, "agents/error-agents-off.json");
        body["error"]!.GetValue<string>().ShouldBe("agents_off");
    }
}
