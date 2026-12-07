using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Speakers.Phone;

// The phone's speakers through the public API: create with the C5 golden, replace with a C6 body. Server accept, view labels and
// the journey build on it.
public abstract class PhoneSpeakersFixture : SpeakersApiFixture
{
    public const string CreateGolden = "recordings/create-request-speakers.json";
    public const string PutGolden = "speakers/phone-speakers-request.json";

    // The C5 golden as the request body, under its own external id so a test can create it more than once.
    protected static JsonNode CreateBody(string externalId)
    {
        var body = Golden.Load(CreateGolden);
        body["externalId"] = externalId;
        return body;
    }

    // Posts the C5 golden. The returned id is the new recording's.
    protected async Task<Guid> CreateWithPhoneSpeakersAsync(string externalId = "phone-speakers-golden")
    {
        var response = await Client.PostAsJsonAsync("/api/recordings", CreateBody(externalId));
        response.EnsureSuccessStatusCode();
        return Guid.Parse((await JsonOf(response))!["id"]!.GetValue<string>());
    }

    protected Task<HttpResponseMessage> PutPhoneSpeakersAsync(Guid id, JsonNode body)
        => Client.PutAsJsonAsync($"/api/recordings/{id}/speakers/phone", body);

    protected static JsonNode PutBody() => Golden.Load(PutGolden);
}
