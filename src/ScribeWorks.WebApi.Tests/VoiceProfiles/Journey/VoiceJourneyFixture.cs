using System.Buffers.Text;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Web;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;
using ScribeWorks.WebApi.Tests.Webhooks;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Journey;

// The server journey's fixture: the speaker job with scripted voices and a saving step that really saves speakers, the three voice
// fakes (so it runs without ffmpeg or the model), and the recording events captured. The app is shared by a class's tests, so each
// test starts with the switch off and uses people of its own.
public abstract class VoiceJourneyFixture : VoiceJobsFixture
{
    protected const string POLICY_URL = "https://example.test/retention-policy";

    protected override bool UseFakeSpeakerResults => false;

    protected FakeVoiceEmbedder Embedder { get; } = new();

    protected FakeEnrolmentAnalyser Analyser { get; } = new();

    protected CapturingRecordingEvents Events { get; } = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.AddSingleton<IVoiceEmbedder>(Embedder);
        services.AddSingleton<IEnrolmentAnalyser>(Analyser);
        services.AddSingleton<IEnrolmentAudio>(new FakeEnrolmentAudio());
        services.RemoveAll<IRecordingEvents>();
        services.AddSingleton<IRecordingEvents>(Events);
    };

    [SetUp]
    public async Task StartWithTheSwitchOff()
    {
        Embedder.ModelSha = SpeakerModels.EMBEDDING_SHA;
        VoiceReader.Reset();
        await Voice.SetSwitchAsync(on: false, policyUrl: null);
    }

    // Each consent gets its own minute on the fake clock: the server picks a person's latest consent by time, and two on the same
    // frozen instant would be told apart by their random ids.
    protected async Task<Guid> SignAfterAMinuteAsync(HttpClient person)
    {
        Clock.Advance(TimeSpan.FromMinutes(1));
        return await JourneySteps.SignAsync(person, "Journey Owner");
    }

    protected Task MakeProfileAsync(HttpClient person, float first)
    {
        Clock.Advance(TimeSpan.FromMinutes(1));
        return JourneySteps.EnrolAsync(person, first, "Journey Owner");
    }

    protected async Task<HttpClient> PersonAsync(string email) => ClientFor(await TestUsers.ApprovedAsync(email));

    // A phone signed in as the person, through the public mint and exchange. Its bearer is the device secret.
    protected async Task<HttpClient> PhoneOfAsync(string email, string deviceName = "Pixel 9")
    {
        using var person = ClientFor(email);
        var verifier = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));
        var challenge = Base64Url.EncodeToString(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
        using var minted = await person.PostAsJsonAsync("/api/auth/device-sessions/codes", new { challenge, state = "Zm9vYmFyYmF6cXV4", deviceName });
        minted.EnsureSuccessStatusCode();
        var url = new Uri((await minted.Content.ReadFromJsonAsync<JsonNode>())!["openAppUrl"]!.GetValue<string>());
        var code = HttpUtility.ParseQueryString(url.Query)["code"];
        using var exchanged = await AnonymousClient.PostAsJsonAsync("/api/auth/device-sessions/exchange", new { code, verifier });
        exchanged.EnsureSuccessStatusCode();
        var secret = (await exchanged.Content.ReadFromJsonAsync<JsonNode>())!["secret"]!.GetValue<string>();
        var phone = Factory.CreateClient();
        phone.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", secret);
        return phone;
    }
}
