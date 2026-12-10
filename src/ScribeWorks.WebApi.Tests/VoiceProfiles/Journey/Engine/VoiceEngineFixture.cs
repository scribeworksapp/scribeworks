using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Tests.Speakers;
using ScribeWorks.WebApi.Tests.Speakers.Kit;
using ScribeWorks.WebApi.Tests.Speakers.Engine;

namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Journey.Engine;

// The voice-profile fixture with no fakes: the real engine, the real enrolment checks and the real matching, through the public
// API. Needs ffmpeg and the two models (EngineRequirements): Ignored locally without them, required in CI. A run is waited for
// with a bound of 120 s, because the real engine takes longer than SpeakerJobsFixture's 5 s.
[NonParallelizable]
public abstract class VoiceEngineFixture : VoiceFixture
{
    protected const string ROOT = "/api/voice-profile";

    private static readonly TimeSpan RunLimit = TimeSpan.FromSeconds(120);

    [OneTimeSetUp]
    public void RequireTheEngine()
    {
        EngineRequirements.RequireFfmpeg();
        EngineRequirements.RequireModels(SpeakerModels.Folder);
    }

    [SetUp]
    public Task SwitchOnAsync() => Voice.SetSwitchAsync(on: true);

    protected static string Clip(string name)
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory != null && !File.Exists(Path.Combine(directory.FullName, "Speakers", "Engine", "Audio", name)))
        {
            directory = directory.Parent;
        }

        directory.ShouldNotBeNull($"the clip {name} was not found above the test output folder");
        return Path.Combine(directory.FullName, "Speakers", "Engine", "Audio", name);
    }

    // A stretch of a clip as a WAV, decoded the way the server decodes audio.
    protected static async Task<byte[]> WavOfAsync(string clip, int offsetMs, int lengthMs)
        => WavFile.From(await FfmpegPcmReader.ReadAsync(Clip(clip), offsetMs, lengthMs, CancellationToken.None));

    protected async Task<HttpClient> PersonAsync(string email) => ClientFor(await TestUsers.ApprovedAsync(email));

    protected static ByteArrayContent Body(byte[] bytes, string contentType)
    {
        var content = new ByteArrayContent(bytes);
        content.Headers.TryAddWithoutValidation("Content-Type", contentType);
        return content;
    }

    protected static async Task<JsonNode> JsonBodyAsync(HttpResponseMessage response)
    {
        var text = await response.Content.ReadAsStringAsync();
        response.IsSuccessStatusCode.ShouldBeTrue($"{(int)response.StatusCode} {text}");
        return JsonNode.Parse(text)!;
    }

    protected static async Task<Guid> ConsentAsync(HttpClient client, string signedName)
    {
        using var response = await client.PostAsJsonAsync($"{ROOT}/consent", new { version = "1", agreed = true, signedName, locale = "en-GB", client = "web" });
        return Guid.Parse((await JsonBodyAsync(response))["consentId"]!.GetValue<string>());
    }

    protected static async Task<JsonNode> PostPartAsync(HttpClient client, Guid consentId, int step, byte[] wav)
    {
        using var response = await client.PostAsync($"{ROOT}/chunks?consentId={consentId}&step={step}", Body(wav, "audio/wav"));
        return await JsonBodyAsync(response);
    }

    // Waits for the speaker job on a recording to stop, up to 120 s, and gives what the database holds then.
    protected async Task<SpeakersRead> WaitForRunAsync(Guid recordingId)
    {
        using var deadline = new CancellationTokenSource(RunLimit);
        using var ticks = new PeriodicTimer(TimeSpan.FromMilliseconds(200));
        var read = await ReadSpeakersAsync(recordingId);
        try
        {
            while (read.State is SpeakersState.Queued or SpeakersState.Running)
            {
                await ticks.WaitForNextTickAsync(deadline.Token);
                read = await ReadSpeakersAsync(recordingId);
            }
        }
        catch (OperationCanceledException)
        {
            // Out of time: the assertion below says where the run stayed.
        }

        read.State.ShouldBe(SpeakersState.Done, $"the run ended {read.State} at {read.Progress}%: {read.Error}");
        return read;
    }
}
