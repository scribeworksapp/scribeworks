using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Tests.Speakers;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Shared;

// A recording of Sam Lee's (the owner) with three speakers: Sam as 1, Lena Fischer as 2 and nobody as 3. Every test makes people of its own
// and puts the switches back afterwards, because the fixture's tests share one database.
public abstract class SharedSpeakersFixture : VoiceFixture
{
    protected static readonly float[] Print = [0.6f, 0.8f, 0f];

    protected RecordingLiveEvents Live { get; } = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices?.Invoke(services);
        services.AddSingleton<ILiveEvents>(Live);
    };

    [TearDown]
    public async Task SwitchesOffAsync()
    {
        await Voice.SetSharedAsync(on: false);
        Live.Clear();
    }

    protected sealed record Person(string Email, HttpClient Client, Guid Id, string Name);

    protected async Task<Person> PersonAsync(string email)
    {
        var client = ClientFor(await TestUsers.ApprovedAsync(email));
        var me = (await client.GetFromJsonAsync<JsonNode>("/api/me"))!;
        return new Person(email, client, await Voice.ReadUserIdAsync(email), me["name"]!.GetValue<string>());
    }

    // Voice profiles and shared matching on, the owner and the recording made, speakers seeded and Sam matched with the owner's own profile.
    protected async Task<(Person Sam, Person Lena, Guid Recording)> SceneAsync(string tag, bool ownerSigned = false, bool lenaSigned = true, bool lenaMatched = true)
    {
        await Voice.SetSwitchAsync(on: true);
        await Voice.SetSharedAsync(on: true);
        var sam = await PersonAsync($"sam-{tag}@example.test");
        var lena = await PersonAsync($"lena-{tag}@example.test");
        if (ownerSigned)
        {
            await Voice.SeedSharedProfileAsync(sam.Email, Print, SpeakerModels.EMBEDDING_SHA);
        }

        if (lenaSigned)
        {
            await Voice.SeedSharedProfileAsync(lena.Email, Print, SpeakerModels.EMBEDDING_SHA);
        }

        var recording = await CreateAsync(sam.Client, NewRequest($"shared-speakers-{tag}"));
        await SeedSpeakersAsync(recording, (1, sam.Name, [0]), (2, null, [1]), (3, null, [2]));
        await Voice.SetVoiceMatchAsync(recording, 1, VoiceMatch.Matched, 0.7);
        if (lenaMatched)
        {
            await Voice.SetColleagueMatchAsync(recording, 2, lena.Email);
        }

        Live.Clear();
        return (sam, lena, recording);
    }

    // The people whose open screens were told to re-read this recording.
    protected IReadOnlyList<Guid> ToldAbout(Guid recording)
        => Live.Sent.Where(x => x.Event is RecordingChanged changed && changed.RecordingId == recording).Select(x => x.UserId).ToList();

    protected static async Task<JsonNode> ViewAsync(HttpClient client, Guid recording)
    {
        var response = await client.GetAsync($"/api/recordings/{recording}");
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!;
    }

    protected static JsonNode RowOf(JsonNode view, int number)
        => view["speakers"]!["rows"]!.AsArray().Single(r => r!["number"]!.GetValue<int>() == number)!;

    protected static string? NoteOf(JsonNode view) => view["speakers"]!["matchNote"]?.GetValue<string>();

    protected static string? Text(JsonNode row, string field) => row[field]?.GetValue<string>();
}
