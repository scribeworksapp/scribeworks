using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.DeviceSessions;

namespace ScribeWorks.WebApi.Tests.Identity.PhonePath;

[TestFixture]
public class DeviceKeyHeaderTests : DeviceSignInFixture
{
    private const string JWT = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U";

    private const string UNKNOWN_SECRET = "swd_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

    [Test]
    public async Task AppPath_WhenKeyHeaderAndJwtBearer_ShouldAuthenticateWithKey()
    {
        var secret = SecretOf(await SignInPhoneAsync(Client));
        using var phone = PhoneWithKeyAndOptionalBearer(secret, JWT);

        var response = await phone.GetAsync("/api/app/me");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["email"]!.GetValue<string>().ShouldBe(ADMIN_EMAIL);
    }

    [Test]
    public async Task AppPath_WhenKeyHeaderInvalid_ShouldAnswerNotSignedIn()
    {
        using var phone = PhoneWithKeyAndOptionalBearer(UNKNOWN_SECRET, JWT);

        var response = await phone.GetAsync("/api/app/me");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await ErrorOf(response)).ShouldBe("not_signed_in");
    }

    [Test]
    public async Task Hub_WhenKeyHeaderOnAppPath_ShouldNegotiate()
    {
        var secret = SecretOf(await SignInPhoneAsync(Client));
        using var phone = Factory.CreateClient();
        phone.DefaultRequestHeaders.Add(DeviceBearer.KEY_HEADER, secret);

        var response = await phone.PostAsync("/api/app/hubs/live/negotiate?negotiateVersion=1", null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await BodyOf(response))["connectionToken"].ShouldNotBeNull();
    }

    [Test]
    public async Task Exchange_WhenJwtBearerPresent_ShouldStillRedeem()
    {
        var (verifier, challenge) = NewPkce();
        var code = await MintCodeAsync(Client, challenge);
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/app/auth/device-sessions/exchange")
        {
            Content = JsonContent.Create(new { code, verifier }),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", JWT);

        var response = await AnonymousClient.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    [Test]
    public async Task Options_WhenJwtBearerPresent_ShouldStillAnswer()
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/app/auth/options");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", JWT);

        var response = await AnonymousClient.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        ContractShape.AssertMatches(await BodyOf(response), "identity/auth-options.json");
    }

    [Test]
    public void SecretOf_WhenKeyHeaderEmpty_ShouldNotFallBackToAuthorization()
    {
        var secret = "swd_" + new string('a', 43);
        var request = new DefaultHttpContext().Request;
        request.Headers[DeviceBearer.KEY_HEADER] = "";
        request.Headers.Authorization = $"Bearer {secret}";

        DeviceBearer.SecretOf(request).ShouldBe("");
        DeviceBearer.IsPresentedOn(request).ShouldBeTrue();
    }

    [Test]
    public async Task AppPath_WhenKeyHeaderRepeatedWithValidBearer_ShouldAnswerNotSignedIn()
    {
        var secret = SecretOf(await SignInPhoneAsync(Client));
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/app/me");
        request.Headers.Add(DeviceBearer.KEY_HEADER, new[] { secret, secret });
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", secret);

        var response = await AnonymousClient.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await ErrorOf(response)).ShouldBe("not_signed_in");
    }

    [Test]
    public async Task AppPath_WhenMixedCaseKeyHeader_ShouldAuthenticate()
    {
        var secret = SecretOf(await SignInPhoneAsync(Client));
        using var phone = Factory.CreateClient();
        phone.DefaultRequestHeaders.Add("x-scribeworks-key", secret);

        (await phone.GetAsync("/api/app/me")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    private HttpClient PhoneWithKeyAndOptionalBearer(string secret, string? bearer)
    {
        var phone = Factory.CreateClient();
        phone.DefaultRequestHeaders.Add(DeviceBearer.KEY_HEADER, secret);
        if (bearer is not null)
        {
            phone.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
        }
        return phone;
    }
}
