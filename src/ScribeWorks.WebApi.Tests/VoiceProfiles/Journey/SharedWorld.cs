using System.Collections.Concurrent;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.VoiceProfiles.Shared;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Journey;

// One call and its reply as the person's client saw it, kept so a test can read everything the server ever said.
public sealed record Reply(string By, string Request, int Status, string Body);

// Keeps every reply of the client it wraps.
public sealed class ReplyTape(string by, ConcurrentQueue<Reply> into) : DelegatingHandler
{
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var response = await base.SendAsync(request, cancellationToken);
        var body = response.Content.Headers.ContentType?.MediaType is "audio/mp4" or "audio/webm" ? string.Empty : await response.Content.ReadAsStringAsync(cancellationToken);
        into.Enqueue(new Reply(by, $"{request.Method} {request.RequestUri?.PathAndQuery}", (int)response.StatusCode, body));
        return response;
    }
}

public sealed record Member(string Email, HttpClient Client, Guid Id, string Name);

// Mara is the admin; Sam owns the recordings and has no profile; Lena, Ben and Dana have profiles; the stranger has an account and nothing else.
public sealed record World(Member Mara, Member Sam, Member Lena, Member Ben, Member Dana, Member Stranger)
{
    public const float LENA = 10, BEN = 20, DANA = 30, CUSTOMER = 40, SAM = 50;

    public IEnumerable<Member> Everyone => [Mara, Sam, Lena, Ben, Dana, Stranger];
}

// Step 1 of the journey, through the HTTP surface only: what Mara, Lena, Ben and Dana do to get where the later steps start.
public static class SharedWorld
{
    public const string POLICY_URL = "https://example.test/retention-policy";

    public const string SHARED = "/api/voice-profile/shared-consent";

    public const string OWN_ONLY = "/api/voice-profile/own-only";

    public static async Task<World> BuildAsync(Func<string, Task<Member>> memberOf, Member mara, Action tick, string tag)
    {
        var sam = await memberOf($"sam-{tag}@example.test");
        var lena = await memberOf($"lena-{tag}@example.test");
        var ben = await memberOf($"ben-{tag}@example.test");
        var dana = await memberOf($"dana-{tag}@example.test");
        var stranger = await memberOf($"stranger-{tag}@example.test");

        (await mara.Client.PutAsJsonAsync(JourneySteps.ADMIN, new { enabled = true, policyUrl = POLICY_URL, checklist = true, unusedMonths = 12 })).EnsureSuccessStatusCode();
        tick();
        await JourneySteps.EnrolAsync(ben.Client, World.BEN, "Ben Journey");
        tick();
        await JourneySteps.EnrolAsync(dana.Client, World.DANA, "Dana Journey");

        await TurnSharedOnAsync(mara);

        tick();
        await EnrolWithBothAsync(lena.Client, World.LENA, "Lena Journey");
        tick();
        (await SignAsync(ben.Client, "Ben Journey")).EnsureSuccessStatusCode();
        return new World(mara, sam, lena, ben, dana, stranger);
    }

    public static async Task TurnSharedOnAsync(Member mara)
        => (await mara.Client.PutAsJsonAsync($"{JourneySteps.ADMIN}/shared", new { enabled = true, places = SharedPlaces.Defaults, checklist = true })).EnsureSuccessStatusCode();

    public static Task<HttpResponseMessage> SignAsync(HttpClient person, string signedName)
        => person.PostAsJsonAsync(SHARED, new { version = "shared-1", agreed = true, livesOutside = true, signedName, locale = "en-GB", client = "web" });

    public static Task<HttpResponseMessage> OwnOnlyAsync(HttpClient person, bool removeNames)
        => person.PostAsJsonAsync(OWN_ONLY, new { removeNames });

    // The consent with the shared part in it, three passage parts, then the profile: a person signing for both at once.
    public static async Task EnrolWithBothAsync(HttpClient person, float first, string signedName)
    {
        using var consent = await person.PostAsJsonAsync($"{JourneySteps.PAGE}/consent", new
        {
            version = "1",
            agreed = true,
            signedName,
            locale = "en-GB",
            client = "web",
            shared = new { version = "shared-1", agreed = true, livesOutside = true },
        });
        consent.EnsureSuccessStatusCode();
        var consentId = Guid.Parse((await consent.Content.ReadFromJsonAsync<JsonNode>())!["consentId"]!.GetValue<string>());
        foreach (var step in new[] { 1, 2, 3 })
        {
            using var part = await person.PostAsync($"{JourneySteps.PAGE}/chunks?consentId={consentId}&step={step}", JourneySteps.Audio(FakeEnrolmentAudio.BytesOf(first, 0f, 0f)));
            part.EnsureSuccessStatusCode();
        }

        using var created = await person.PostAsJsonAsync(JourneySteps.PAGE, new { consentId });
        created.EnsureSuccessStatusCode();
    }
}
