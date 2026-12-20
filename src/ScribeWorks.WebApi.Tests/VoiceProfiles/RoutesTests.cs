using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles;

// Guards and auth only. No test here reads a stub's body: each route's positive check is in the task that makes it real.
[TestFixture]
public class RoutesTests : VoiceApiFixture
{
    private const string CONSENT_ID = "6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f";

    private static readonly (HttpMethod Method, string Path)[] ALL_ROUTES =
    [
        (HttpMethod.Get, "/api/voice-profile"),
        (HttpMethod.Get, "/api/voice-profile/consent-record"),
        (HttpMethod.Delete, "/api/voice-profile"),
        (HttpMethod.Post, "/api/voice-profile/consent"),
        (HttpMethod.Post, $"/api/voice-profile/chunks?consentId={CONSENT_ID}&step=1"),
        (HttpMethod.Post, "/api/voice-profile"),
        (HttpMethod.Post, "/api/voice-profile/test"),
        (HttpMethod.Get, "/api/voice-profile/phone"),
        (HttpMethod.Get, "/api/admin/voice-profiles"),
        (HttpMethod.Put, "/api/admin/voice-profiles"),
        (HttpMethod.Post, "/api/voice-profile/shared-consent"),
        (HttpMethod.Post, "/api/voice-profile/own-only"),
        (HttpMethod.Put, "/api/admin/voice-profiles/shared"),
        (HttpMethod.Post, "/api/recordings/6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f/speakers/6f1c2d3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f/unmatch"),
    ];

    [Test]
    public async Task EveryRoute_WhenSignedOut_ShouldBe401()
    {
        foreach (var (method, path) in ALL_ROUTES)
        {
            using var response = await AnonymousClient.SendAsync(new HttpRequestMessage(method, path));

            response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized, $"{method} {path}");
        }
    }

    [Test]
    public async Task EnrolmentRoutes_WhenSwitchOff_ShouldBe409VoiceProfilesOff()
    {
        await Voice.SetSwitchAsync(on: false);
        using var member = ClientFor(await TestUsers.ApprovedAsync("off-switch@example.test"));
        (await Voice.ReadSwitchAsync()).Enabled.ShouldBeFalse();
        var consent = new { version = "1", agreed = true, signedName = "Off Switch", locale = "en-GB", client = "web" };

        await ShouldBeOffAsync(await member.PostAsJsonAsync("/api/voice-profile/consent", consent), "consent");
        await ShouldBeOffAsync(await member.PostAsync($"/api/voice-profile/chunks?consentId={CONSENT_ID}&step=1", new ByteArrayContent(FakeEnrolmentAudio.BytesOf(1f))), "chunks");
        await ShouldBeOffAsync(await member.PostAsJsonAsync("/api/voice-profile", new { consentId = CONSENT_ID }), "create");
        await ShouldBeOffAsync(await member.PostAsync("/api/voice-profile/test", new ByteArrayContent(FakeEnrolmentAudio.BytesOf(1f))), "test");
    }

    [Test]
    public async Task AdminRoutes_ForAMember_ShouldBe403()
    {
        using var member = ClientFor(await TestUsers.ApprovedAsync("not-admin-voice@example.test"));

        (await member.GetAsync("/api/admin/voice-profiles")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await member.PutAsJsonAsync("/api/admin/voice-profiles", new { unusedMonths = 6 })).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await member.PutAsJsonAsync("/api/admin/voice-profiles/shared", new { enabled = false })).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Page_WhenOff_ShouldBeStateOff()
    {
        await Voice.SetSwitchAsync(on: false);
        using var member = ClientFor(await TestUsers.ApprovedAsync("page-off@example.test"));

        var page = (await member.GetFromJsonAsync<JsonNode>("/api/voice-profile"))!;

        page["state"]!.GetValue<string>().ShouldBe("off");
    }

    private static async Task ShouldBeOffAsync(HttpResponseMessage response, string route)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.Conflict, route);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("voice_profiles_off", route);
    }
}
