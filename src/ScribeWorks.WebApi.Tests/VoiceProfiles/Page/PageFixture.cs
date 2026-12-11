using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Page;

// Shared arrangers for the page tests. The fixture's app is shared by a class's tests, so each test sets the switch it needs.
public abstract class PageFixture : VoiceApiFixture
{
    protected const string PAGE = "/api/voice-profile";

    [SetUp]
    public void ResetEmbedder() => Embedder.ModelSha = ScribeWorks.WebApi.Features.Speakers.Engine.SpeakerModels.EMBEDDING_SHA;

    // A person with a ready profile, seen now. Returns the profile's Id.
    protected async Task<Guid> ReadyPersonAsync(string email, int months = 12)
    {
        await Voice.SetSwitchAsync(on: true, months);
        await TestUsers.ApprovedAsync(email);
        var id = await Voice.SeedProfileAsync(email, FakeVoiceEmbedder.PrintOf(1), Embedder.ModelSha);
        await Voice.SetLastSeenAsync(email, Clock.GetUtcNow());
        return id;
    }

    protected static async Task<JsonNode> PageOfAsync(HttpClient client)
    {
        using var response = await client.GetAsync(PAGE);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!;
    }

    protected static JsonNode PlaceOf(JsonNode page, string name) => page["places"]!.AsArray().Single(p => p!["name"]!.GetValue<string>() == name)!;

    protected static string Version(Guid profileId) => profileId.ToString("N");

}
