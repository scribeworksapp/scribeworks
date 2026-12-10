using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Agents;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles;

// Who may call the phone route (V2). Only a phone's own device session gets in; the body is never read here, only that no print
// comes back to anyone else.
[TestFixture]
public class PhoneRouteTests : VoiceApiFixture
{
    private const string PHONE = "/api/voice-profile/phone";

    [Test]
    public async Task Phone_WithACookie_ShouldBe404NoDeviceSession()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("phone-cookie@example.test"));

        var response = await person.GetAsync(PHONE);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("no_device_session");
    }

    [Test]
    public async Task Phone_WithADeviceSession_ShouldBeSignedIn()
    {
        using var phone = await PhoneClientAsync("phone-own@example.test");

        var response = await phone.GetAsync(PHONE);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Phone_WithAnAgentToken_ShouldBe401WithNoPrint()
    {
        await Voice.SetSwitchAsync(on: true);
        var (_, accessToken, _) = await AgentConnectionsHelper.ConnectAsync(this, "phone-agent@example.test", "Test agent", "agent.example.test", "read");
        using var agent = Factory.CreateClient();
        agent.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

        var response = await agent.GetAsync(PHONE);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        await ShouldHaveNoPrintAsync(response);
    }

    [Test]
    public async Task Phone_ThroughTheMcpGateway_ShouldBe401WithNoPrint()
    {
        await Voice.SetSwitchAsync(on: true);
        await TestUsers.ApprovedAsync("phone-gateway@example.test");
        using var gateway = Factory.CreateClient();
        gateway.DefaultRequestHeaders.Add(GATEWAY_HEADER, "phone-gateway@example.test");

        var response = await gateway.GetAsync(PHONE);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        await ShouldHaveNoPrintAsync(response);
    }

    private static async Task ShouldHaveNoPrintAsync(HttpResponseMessage response)
    {
        var text = await response.Content.ReadAsStringAsync();
        text.ShouldNotContain("print");
        (JsonNode.Parse(text)!)["error"]!.GetValue<string>().ShouldBe("not_signed_in");
    }
}
