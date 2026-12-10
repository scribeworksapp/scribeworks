using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.VoiceProfiles.Enrolment;
using ScribeWorks.WebApi.Tests.Webhooks;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Journey;

// The phone journey's fixture: the phone's speakers (C5 create, C6 replace), a scripted voice reader, the three voice fakes and the
// recording events captured. The app is shared by a class's tests, so each test starts with the switch on and uses a person of its own.
public abstract class VoicePhoneJourneyFixture : VoicePhoneSpeakersFixture
{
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
    public async Task StartWithTheSwitchOn()
    {
        Embedder.ModelSha = SpeakerModels.EMBEDDING_SHA;
        VoiceReader.Reset();
        await Voice.SetSwitchAsync(on: true);
    }

    // A signed-in person who made their profile through the API from parts that sound like voice 5.
    protected async Task<HttpClient> EnrolledPersonAsync(string email)
    {
        var person = ClientFor(await TestUsers.ApprovedAsync(email));
        await JourneySteps.EnrolAsync(person, first: 5);
        return person;
    }

    // The C5 golden under its own external id, its owner hint carrying the profile's model sha. Pass null for no hint.
    protected static JsonNode HintedCreateBody(string externalId, bool hint = true)
    {
        var body = CreateBody(externalId);
        if (hint)
        {
            body["speakers"]!["owner"]!["modelSha"] = SpeakerModels.EMBEDDING_SHA;
        }
        else
        {
            body["speakers"]!["owner"] = null;
        }

        return body;
    }

    // The C6 golden, its hint on speaker 3 carrying the profile's model sha, or no hint.
    protected static JsonNode HintedReplaceBody(bool hint = true)
    {
        var body = PutBody();
        if (hint)
        {
            body["speakers"]!["owner"]!["modelSha"] = SpeakerModels.EMBEDDING_SHA;
        }
        else
        {
            body["speakers"]!["owner"] = null;
        }

        return body;
    }

    protected static async Task<Guid> PostCreateAsync(HttpClient person, JsonNode body)
    {
        using var response = await person.PostAsJsonAsync("/api/recordings", body);
        response.EnsureSuccessStatusCode();
        return Guid.Parse((await JsonOf(response))!["id"]!.GetValue<string>());
    }

    protected static Task<HttpResponseMessage> ReplaceAsync(HttpClient person, Guid id, JsonNode body)
        => person.PutAsJsonAsync($"/api/recordings/{id}/speakers/phone", body);

    protected void ShouldHaveRaisedNoSpeakersNamed(Guid recordingId)
        => Events.All.Where(e => e.RecordingId == recordingId).ShouldNotContain(e => e.Type == EventTypes.SPEAKERS_NAMED);
}
