using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;
using ScribeWorks.WebApi.Tests.VoiceProfiles.Page;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Shared;

// Signing, stopping and the page's choice, with ISharedNames replaced by a recording fake. The database is shared by the whole run, so
// both switches go back to off after every test.
public abstract class SharedVoiceFixture : PageFixture
{
    protected const string SHARED = "/api/voice-profile/shared-consent";
    protected const string OWN_ONLY = "/api/voice-profile/own-only";

    protected RecordingSharedNames Names { get; } = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices?.Invoke(services);
        services.AddSingleton<ISharedNames>(Names);
    };

    [TearDown]
    public async Task SwitchesOffAsync()
    {
        await Voice.SetSharedAsync(on: false);
        await Voice.SetSwitchAsync(on: false);
    }

    // A person with a ready profile who has not signed for shared matching, with both switches on.
    protected async Task<HttpClient> ReadyOnAsync(string email)
    {
        await ReadyPersonAsync(email);
        await Voice.SetSharedAsync(on: true);
        return ClientFor(email);
    }

    protected static object SignBody(
        string signedName = "Lena Fischer", bool agreed = true, bool livesOutside = true, string version = "shared-1", string client = "web", string? locale = "en-GB")
        => new { version, agreed, livesOutside, signedName, locale, client };

    protected static Task<HttpResponseMessage> SignAsync(HttpClient client, object? body = null) => client.PostAsJsonAsync(SHARED, body ?? SignBody());

    protected static async Task<string?> ErrorOf(HttpResponseMessage response) => (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]?.GetValue<string>();

    protected static SharedNamedView NamedView(Guid recordingId)
        => new("Named in 14 colleagues' recordings", "Made by 4 people since 21 Dec 2026. You can open 1 of them:", "Also take my name off the 14 recordings where my voice was matched", [new SharedNamedRecording(recordingId, "Design review")]);
}
