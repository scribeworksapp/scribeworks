using System.Buffers.Text;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Web;

namespace ScribeWorks.WebApi.Tests.DeviceSessions;

// Shared steps of the phone sign-in handoff, all through the public API: mint a code as a signed-in person, exchange it, and
// call as the phone with its bearer. Each fixture is its own app, so the exchange limiter's budget is its own.
public abstract class DeviceSignInFixture : ApiTestFixture
{
    protected const string STATE = "Zm9vYmFyYmF6cXV4";

    protected static (string Verifier, string Challenge) NewPkce()
    {
        var verifier = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));
        return (verifier, Base64Url.EncodeToString(SHA256.HashData(Encoding.ASCII.GetBytes(verifier))));
    }

    protected static async Task<JsonNode> BodyOf(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<JsonNode>())!;

    protected static async Task<string> ErrorOf(HttpResponseMessage response) => (await BodyOf(response))["error"]!.GetValue<string>();

    protected static Task<HttpResponseMessage> PostMint(HttpClient client, string challenge, string deviceName = "Pixel 9")
        => client.PostAsJsonAsync("/api/auth/device-sessions/codes", new { challenge, state = STATE, deviceName });

    protected static Task<HttpResponseMessage> PostExchange(HttpClient client, string? code, string? verifier)
        => client.PostAsJsonAsync("/api/auth/device-sessions/exchange", new { code, verifier });

    // The code the person's confirm page would hand the app, pulled out of openAppUrl.
    protected static async Task<string> MintCodeAsync(HttpClient person, string challenge, string deviceName = "Pixel 9")
    {
        var response = await PostMint(person, challenge, deviceName);
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var url = new Uri((await BodyOf(response))["openAppUrl"]!.GetValue<string>());
        return HttpUtility.ParseQueryString(url.Query)["code"]!;
    }

    // Signs the phone in as the person and returns the exchange's body.
    protected async Task<JsonNode> SignInPhoneAsync(HttpClient person, string deviceName = "Pixel 9")
    {
        var (verifier, challenge) = NewPkce();
        var response = await PostExchange(AnonymousClient, await MintCodeAsync(person, challenge, deviceName), verifier);
        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        return await BodyOf(response);
    }

    protected HttpClient PhoneWith(string secret)
    {
        var phone = Factory.CreateClient();
        phone.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", secret);
        return phone;
    }

    protected static string SecretOf(JsonNode exchange) => exchange["secret"]!.GetValue<string>();

    protected static string SessionIdOf(JsonNode exchange) => exchange["session"]!["id"]!.GetValue<string>();
}
