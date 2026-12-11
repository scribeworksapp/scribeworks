using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Admin;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;
using ScribeWorks.WebApi.Tests.Speakers;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Admin;

// The base for the admin, forget and sweep tests. The app is shared by a class's tests, so every test starts from no profiles, no
// parts and the switch off, and uses people of its own. Live events are recorded.
public abstract class AdminFixture : VoiceApiFixture
{
    protected const string POLICY_URL = "https://example.test/retention-policy";

    protected static readonly float[] PRINT = FakeVoiceEmbedder.PrintOf(1f);

    protected RecordingLiveEvents Live { get; } = new();

    protected VoiceSweep Sweep => Factory.Services.GetServices<IHostedService>().OfType<VoiceSweep>().Single();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices?.Invoke(services);
        services.AddSingleton<ILiveEvents>(Live);
    };

    [SetUp]
    public async Task StartFromNothing()
    {
        await Voice.SetSwitchAsync(on: true, months: 12, policyUrl: POLICY_URL);
        (await PutAsync(new { enabled = false, confirm = "DELETE" })).EnsureSuccessStatusCode();
        await Voice.SetSwitchAsync(on: false, months: 12, policyUrl: null);
    }

    protected Task<HttpResponseMessage> PutAsync(object body) => Client.PutAsJsonAsync("/api/admin/voice-profiles", body);

    protected async Task<JsonNode> GetViewAsync() => (await Client.GetFromJsonAsync<JsonNode>("/api/admin/voice-profiles"))!;

    protected static async Task<string> ErrorOfAsync(HttpResponseMessage response)
        => (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>();

    // A person with a profile made at that time, and the switch on.
    protected async Task<string> EnrolledAsync(string email, DateTimeOffset? createdAt = null)
    {
        await TestUsers.ApprovedAsync(email);
        await Voice.SeedProfileAsync(email, PRINT, SpeakerModels.EMBEDDING_SHA, createdAt: createdAt);
        return email;
    }

    protected async Task<Guid> IdOfAsync(string email)
    {
        var body = (await Client.GetFromJsonAsync<JsonNode>("/api/admin/people"))!;
        var row = body["people"]!.AsArray().Single(r => string.Equals(r!["email"]!.GetValue<string>(), email, StringComparison.OrdinalIgnoreCase))!;
        return Guid.Parse(row["id"]!.GetValue<string>());
    }

    protected int AccountChangedCount(Guid userId) => Live.Sent.Count(s => s.UserId == userId && s.Event is AccountChanged);

    protected async Task<int> EventCountAsync(string email, VoiceEventKind kind)
        => (await Voice.ReadVoiceAsync(email)).Events.Count(e => e.Kind == kind);
}
