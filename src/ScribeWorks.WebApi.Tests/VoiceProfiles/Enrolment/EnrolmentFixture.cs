using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Enrolment;

// What every enrolment test needs: the switch on, a signed-in person, and calls for the four routes. A part's body is
// float32 samples whose first value picks the fake print: the same first value is a part that sounds alike, another is not.
public abstract class EnrolmentFixture : VoiceApiFixture
{
    protected const string ROOT = "/api/voice-profile";

    [SetUp]
    public Task SwitchOnAsync() => Voice.SetSwitchAsync(on: true);

    protected async Task<(HttpClient Client, string Email)> PersonAsync(string email)
        => (ClientFor(await TestUsers.ApprovedAsync(email)), email);

    protected static object ConsentBody(string signedName = "Ada Example", bool agreed = true, string version = "1", string client = "web")
        => new { version, agreed, signedName, locale = "en-GB", client };

    protected static async Task<Guid> ConsentAsync(HttpClient client)
    {
        using var response = await client.PostAsJsonAsync($"{ROOT}/consent", ConsentBody());
        response.EnsureSuccessStatusCode();
        return Guid.Parse((await response.Content.ReadFromJsonAsync<JsonNode>())!["consentId"]!.GetValue<string>());
    }

    protected static Task<HttpResponseMessage> PostPartAsync(HttpClient client, Guid consentId, int step, float first, string contentType = "audio/webm")
        => PostPartBytesAsync(client, consentId, step, FakeEnrolmentAudio.BytesOf(first, 0f, 0f), contentType);

    protected static Task<HttpResponseMessage> PostPartBytesAsync(HttpClient client, Guid consentId, int step, byte[] bytes, string? contentType = "audio/webm")
        => client.PostAsync($"{ROOT}/chunks?consentId={consentId}&step={step}", BodyOf(bytes, contentType));

    protected static Task<HttpResponseMessage> PostTestAsync(HttpClient client, byte[] bytes, string contentType = "audio/webm")
        => client.PostAsync($"{ROOT}/test", BodyOf(bytes, contentType));

    protected static async Task<string?> ErrorOf(HttpResponseMessage response)
        => (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]?.GetValue<string>();

    private static ByteArrayContent BodyOf(byte[] bytes, string? contentType)
    {
        var content = new ByteArrayContent(bytes);
        if (contentType is not null)
        {
            content.Headers.TryAddWithoutValidation("Content-Type", contentType);
        }

        return content;
    }
}
