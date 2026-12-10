using System.Net.Http.Headers;
using ScribeWorks.WebApi.Tests.Agents;
using ScribeWorks.WebApi.Tests.DeviceSessions;

namespace ScribeWorks.WebApi.Tests.Accounts;

// D31: a phone's device session and an agent's access token count as use, on a route that never reads the cookie session.
[TestFixture]
public class LastSeenBearerTests : DeviceSignInFixture
{
    [Test]
    public async Task DeviceBearerRequest_ShouldTouch()
    {
        const string email = "seen.device@example.test";
        using var person = ClientFor(await TestUsers.ApprovedAsync(email));
        using var phone = PhoneWith(SecretOf(await SignInPhoneAsync(person)));
        await LastSeenRead.ClearAsync(this, email);

        using var response = await phone.GetAsync("/api/probes/ping");

        (await LastSeenRead.OfAsync(this, email)).ShouldBe(Clock.GetUtcNow());
    }

    [Test]
    public async Task AgentTokenRequest_ShouldTouch()
    {
        const string email = "seen.agent@example.test";
        var (_, accessToken, _) = await AgentConnectionsHelper.ConnectAsync(this, email, "Claude", "claude.ai", "read rename");
        await LastSeenRead.ClearAsync(this, email);
        using var request = new HttpRequestMessage(HttpMethod.Post, "/mcp") { Content = new StringContent(INITIALIZE, System.Text.Encoding.UTF8, "application/json") };
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("text/event-stream"));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

        using var response = await AnonymousClient.SendAsync(request);

        (await LastSeenRead.OfAsync(this, email)).ShouldBe(Clock.GetUtcNow());
    }

    private const string INITIALIZE = """{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}""";
}
