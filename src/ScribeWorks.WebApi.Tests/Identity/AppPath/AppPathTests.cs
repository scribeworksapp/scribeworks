using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.DeviceSessions;

namespace ScribeWorks.WebApi.Tests.Identity.PhonePath;

// C6: the phone's own path. These never send X-Test-User on the requests under test: the Test scheme outranks the selector.
[TestFixture]
public class AppPathTests : DeviceSignInFixture
{
    private const string UNKNOWN_SECRET = "swd_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

    public static IEnumerable<string> AnonymousUnderApi => ["/api/app/invites/x", "/api/app/hooks/fetch", "/api/app/me"];

    [Test]
    public async Task AppPath_WithKey_ShouldServeSameAsApi()
    {
        using var phone = PhoneWith(SecretOf(await SignInPhoneAsync(Client)));

        foreach (var path in new[] { "me", "recordings" })
        {
            var viaApp = await phone.GetAsync($"/api/app/{path}");
            var viaApi = await phone.GetAsync($"/api/{path}");

            viaApp.StatusCode.ShouldBe(HttpStatusCode.OK);
            viaApi.StatusCode.ShouldBe(HttpStatusCode.OK);
            (await viaApp.Content.ReadAsStringAsync()).ShouldBe(await viaApi.Content.ReadAsStringAsync());
        }
    }

    [Test]
    public async Task AppPath_WithCookieOnly_ShouldBe401()
    {
        var cookies = Factory.CreateClient();
        using var signIn = new HttpRequestMessage(HttpMethod.Post, "/api/probes/session-cookie");
        signIn.Headers.Add(TestAuthHandler.HEADER, ADMIN_EMAIL);
        (await cookies.SendAsync(signIn)).EnsureSuccessStatusCode();
        (await cookies.GetAsync("/api/me")).StatusCode.ShouldBe(HttpStatusCode.OK);

        var response = await cookies.GetAsync("/api/app/recordings");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await ErrorOf(response)).ShouldBe("not_signed_in");
    }

    [Test]
    public async Task AppPath_WithoutKey_ShouldBe401()
    {
        var response = await AnonymousClient.GetAsync("/api/app/recordings");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await ErrorOf(response)).ShouldBe("not_signed_in");
    }

    [Test]
    public async Task AppPath_Exchange_ShouldWorkAnonymously()
    {
        var (verifier, challenge) = NewPkce();
        var code = await MintCodeAsync(Client, challenge);

        var response = await AnonymousClient.PostAsJsonAsync("/api/app/auth/device-sessions/exchange", new { code, verifier });

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        using var phone = PhoneWith(SecretOf(await BodyOf(response)));
        (await phone.GetAsync("/api/app/me")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task AppPath_Options_ShouldWorkAnonymously()
    {
        var response = await AnonymousClient.GetAsync("/api/app/auth/options");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await BodyOf(response), "identity/auth-options.json");
    }

    [TestCaseSource(nameof(AnonymousUnderApi))]
    public async Task AppPath_OtherAnonymousEndpoints_ShouldBe401(string path)
    {
        var response = await AnonymousClient.GetAsync(path);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await ErrorOf(response)).ShouldBe("not_signed_in");
    }

    [TestCaseSource(nameof(AnonymousUnderApi))]
    public async Task AppPath_WithInvalidKeyOnAnonymousEndpoints_ShouldBe401(string path)
    {
        foreach (var secret in new[] { "junk", UNKNOWN_SECRET })
        {
            using var phone = PhoneWith(secret);
            var response = await phone.GetAsync(path);

            response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
            (await ErrorOf(response)).ShouldBe("not_signed_in");
        }

        using var ended = PhoneWith(SecretOf(await SignInPhoneAsync(Client)));
        (await ended.DeleteAsync("/api/auth/device-sessions/current")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var endedResponse = await ended.GetAsync(path);

        endedResponse.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await ErrorOf(endedResponse)).ShouldBe("session_ended");
    }

    [Test]
    public async Task AppPath_Hub_ShouldNegotiateWithQueryToken()
    {
        var secret = SecretOf(await SignInPhoneAsync(Client));

        var response = await AnonymousClient.PostAsync($"/api/app/hubs/live/negotiate?negotiateVersion=1&access_token={secret}", null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await BodyOf(response))["connectionToken"].ShouldNotBeNull();
        (await AnonymousClient.PostAsync("/api/app/hubs/live/negotiate?negotiateVersion=1", null)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task AppPath_QueryTokenOutsideHubs_ShouldBe401()
    {
        var secret = SecretOf(await SignInPhoneAsync(Client));

        var response = await AnonymousClient.GetAsync($"/api/app/me?access_token={secret}");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [TestCase("/api/app")]
    [TestCase("/api/app/")]
    [TestCase("/api/app/hubs")]
    public async Task AppPath_WithNothingAfterPrefix_ShouldBe404AsJson(string path)
    {
        var response = await AnonymousClient.GetAsync(path);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ErrorOf(response)).ShouldBe("not_found");
    }

    [Test]
    public async Task AppPath_WhenMixedCase_ShouldStillRequireKey()
    {
        var response = await AnonymousClient.GetAsync("/API/App/me");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Api_WithKey_ShouldStillWork()
    {
        using var phone = PhoneWith(SecretOf(await SignInPhoneAsync(Client)));

        (await phone.GetAsync("/api/me")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }
}
