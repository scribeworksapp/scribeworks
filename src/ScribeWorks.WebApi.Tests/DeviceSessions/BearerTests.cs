using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.DeviceSessions;

[TestFixture]
public class BearerTests : DeviceSignInFixture
{
    [Test]
    public async Task Bearer_WhenValid_ShouldReachApprovedEndpoint()
    {
        var exchange = await SignInPhoneAsync(Client);
        using var phone = PhoneWith(SecretOf(exchange));

        var response = await phone.GetAsync("/api/probes/whoami");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var me = await phone.GetFromJsonAsync<JsonNode>("/api/me");
        me!["email"]!.GetValue<string>().ShouldBe(ADMIN_EMAIL);
    }

    [Test]
    public async Task Bearer_WhenEnded_ShouldReturn401()
    {
        var exchange = await SignInPhoneAsync(Client);
        using var phone = PhoneWith(SecretOf(exchange));
        (await phone.DeleteAsync("/api/auth/device-sessions/current")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var response = await phone.GetAsync("/api/probes/ping");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await ErrorOf(response)).ShouldBe("session_ended");
    }

    [Test]
    public async Task Bearer_WhenExpired_ShouldReturn401()
    {
        var exchange = await SignInPhoneAsync(Client);
        using var phone = PhoneWith(SecretOf(exchange));
        Clock.Advance(TimeSpan.FromDays(91));

        var response = await phone.GetAsync("/api/probes/ping");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await ErrorOf(response)).ShouldBe("session_ended");
    }

    [Test]
    public async Task Bearer_WhenSecretUnknown_ShouldReturn401()
    {
        using var phone = PhoneWith("swd_" + new string('a', 43));

        var response = await phone.GetAsync("/api/probes/ping");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await ErrorOf(response)).ShouldBe("not_signed_in");
    }

    [Test]
    public async Task Bearer_WhenPendingUser_ShouldReturn403PendingApproval()
    {
        using var pending = ClientFor(await TestUsers.PendingAsync("pending-bearer@example.test"));
        var exchange = await SignInPhoneAsync(pending);
        using var phone = PhoneWith(SecretOf(exchange));

        var response = await phone.GetAsync("/api/probes/ping");

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await ErrorOf(response)).ShouldBe("pending_approval");
        (await phone.GetAsync("/api/probes/signed-in")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Bearer_WhenPersonRejected_ShouldReturn401()
    {
        var email = await TestUsers.ApprovedAsync("soon-rejected@example.test");
        using var person = ClientFor(email);
        var exchange = await SignInPhoneAsync(person);
        using var phone = PhoneWith(SecretOf(exchange));
        var id = (await person.GetFromJsonAsync<JsonNode>("/api/probes/whoami"))!["id"]!.GetValue<string>();
        (await Client.PostAsync($"/api/probes/reject/{id}", null)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var response = await phone.GetAsync("/api/probes/signed-in");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await ErrorOf(response)).ShouldBe("session_ended");
    }

    // The anonymous endpoints that answer for whoever is signed in (/api/me, the consent page's read) read the request's
    // principal. An ended secret fails authentication, so the request stays anonymous and never acts as the person.
    [Test]
    public async Task Bearer_WhenEndedOnAnonymousMe_ShouldBeSignedOut()
    {
        var exchange = await SignInPhoneAsync(Client);
        using var phone = PhoneWith(SecretOf(exchange));
        (await phone.GetFromJsonAsync<JsonNode>("/api/me"))!["signedIn"]!.GetValue<bool>().ShouldBeTrue();
        (await phone.DeleteAsync("/api/auth/device-sessions/current")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var me = await phone.GetFromJsonAsync<JsonNode>("/api/me");

        me!["signedIn"]!.GetValue<bool>().ShouldBeFalse();
        me["email"].ShouldBeNull();
    }

    [Test]
    public async Task Bearer_WhenExpiredOnAnonymousMe_ShouldBeSignedOut()
    {
        var exchange = await SignInPhoneAsync(Client);
        using var phone = PhoneWith(SecretOf(exchange));
        Clock.Advance(TimeSpan.FromDays(91));

        var me = await phone.GetFromJsonAsync<JsonNode>("/api/me");

        me!["signedIn"]!.GetValue<bool>().ShouldBeFalse();
        me["email"].ShouldBeNull();
    }
}
