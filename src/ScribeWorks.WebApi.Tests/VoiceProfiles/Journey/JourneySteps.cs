using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Journey;

// The steps both journeys share, each one a plain HTTP call as a person's browser or phone would make it, plus one bounded wait.
public static class JourneySteps
{
    public const string PAGE = "/api/voice-profile";

    public const string PHONE = "/api/voice-profile/phone";

    public const string ADMIN = "/api/admin/voice-profiles";

    // A voice the fake reader or diarizer hands back: the owner's print with enough speech to be Matched.
    public static ClusterVoice OwnerVoice(float first) => new(FakeVoiceEmbedder.PrintOf(first), 5600);

    public static ClusterVoice OtherVoice(float first) => new(FakeVoiceEmbedder.PrintOf(first), 5000);

    // Consent, then three passage parts that sound alike (the first sample picks the fake print), then the profile.
    public static async Task EnrolAsync(HttpClient person, float first, string signedName = "Ada Example")
    {
        var consentId = await SignAsync(person, signedName);
        foreach (var step in new[] { 1, 2, 3 })
        {
            using var part = await person.PostAsync(
                $"{PAGE}/chunks?consentId={consentId}&step={step}",
                Audio(FakeEnrolmentAudio.BytesOf(first, 0f, 0f)));
            var refusal = part.IsSuccessStatusCode ? string.Empty : $"{(int)part.StatusCode} {await part.Content.ReadAsStringAsync()}";
            refusal.ShouldBeEmpty($"part {step} was refused");
        }

        using var created = await person.PostAsJsonAsync(PAGE, new { consentId });
        created.EnsureSuccessStatusCode();
    }

    public static async Task<Guid> SignAsync(HttpClient person, string signedName = "Ada Example")
    {
        using var response = await person.PostAsJsonAsync($"{PAGE}/consent", new { version = "1", agreed = true, signedName, locale = "en-GB", client = "web" });
        response.EnsureSuccessStatusCode();
        return Guid.Parse((await response.Content.ReadFromJsonAsync<JsonNode>())!["consentId"]!.GetValue<string>());
    }

    public static ByteArrayContent Audio(byte[] bytes)
    {
        var content = new ByteArrayContent(bytes);
        content.Headers.TryAddWithoutValidation("Content-Type", "audio/webm");
        return content;
    }

    public static async Task<JsonNode> PageAsync(HttpClient person)
    {
        using var response = await person.GetAsync(PAGE);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!;
    }

    public static async Task<JsonNode> PhoneAsync(HttpClient phone, string? have = null)
    {
        using var response = await phone.GetAsync(have is null ? PHONE : $"{PHONE}?have={have}");
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!;
    }

    // The recording as its signed-in caller reads it: the speakers block with its state and rows.
    public static async Task<JsonNode> SpeakersOfAsync(HttpClient person, Guid recordingId)
    {
        using var response = await person.GetAsync($"/api/recordings/{recordingId}");
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!["speakers"]!;
    }

    public static JsonNode RowOf(JsonNode speakers, int number)
        => speakers["rows"]!.AsArray().Single(r => r!["number"]!.GetValue<int>() == number)!;

    public static async Task<string> NameOfAsync(HttpClient person)
    {
        using var response = await person.GetAsync("/api/me");
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!["name"]!.GetValue<string>();
    }

    public static async Task<HttpResponseMessage> SayIsMeAsync(HttpClient person, Guid recordingId, int number, bool isMe)
    {
        var speakers = await SpeakersOfAsync(person, recordingId);
        var id = RowOf(speakers, number)["id"]!.GetValue<string>();
        return await person.PostAsJsonAsync($"/api/recordings/{recordingId}/speakers/{id}/me", new { isMe });
    }

    // Waits up to 30 s for what the read says, polling on the real clock. The assertion after it names the step that stayed stuck.
    public static async Task<T> PollForAsync<T>(Func<Task<T>> read, Func<T, bool> done, string what)
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        using var ticks = new PeriodicTimer(TimeSpan.FromMilliseconds(20));
        var value = await read();
        try
        {
            while (!done(value))
            {
                await ticks.WaitForNextTickAsync(deadline.Token);
                value = await read();
            }
        }
        catch (OperationCanceledException)
        {
            // Out of time: the assertion below says which step stayed stuck.
        }

        done(value).ShouldBeTrue(what);
        return value;
    }

    // A run is queued before its route answers, so "done" after one is the new run's.
    public static Task WaitUntilDoneAsync(HttpClient person, Guid recordingId)
        => PollForAsync(async () => (await SpeakersOfAsync(person, recordingId))["state"]!.GetValue<string>(), state => state == "done", "the speaker run never finished");
}
