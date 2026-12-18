using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Transcription.Contracts;
using ScribeWorks.WebApi.Features.Transcription.Engine;
using ScribeWorks.WebApi.Features.Transcription.Files;
using ScribeWorks.WebApi.Features.Transcription.Models;
using ScribeWorks.WebApi.Features.Transcription.Run;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Speakers.Engine;
using ScribeWorks.WebApi.Tests.Summaries.Settings;
using ScribeWorks.WebApi.Tests.Transcription.Cloud;
using ScribeWorks.WebApi.Tests.Transcription.Files;
using ScribeWorks.WebApi.Tests.Transcription.Jobs;
using ScribeWorks.WebApi.Tests.Transcription.Run;

namespace ScribeWorks.WebApi.Tests.Transcription.Journey;

// The host for the server journey: everything the server runs is real (the job runner, ffmpeg, the cutting rules, the apply, the model
// cache, the cloud session) and only the sockets are stubbed: Hugging Face, the providers' speech and model-list endpoints, and the
// native engine, which is the scripted FakeSpeechTranscribers behind the real local/cloud dispatch. The admin is Client; a member's
// client stands for a phone.
public abstract class ServerJourneyFixture : JobsFixture
{
    protected const string ROUTE = "/api/admin/transcription";

    protected const string TURBO = "whisper-large-v3-turbo-int8";

    protected const string TURBO_REF = "local/" + TURBO;

    protected const string KEY = "sk-journey-key-do-not-leak";

    protected const string PROVIDER_BASE = "https://speech.example.test/v1";

    protected const string CLOUD_MODEL = "whisper-1";

    private string? _before;

    private SpokenAudioFile _audio = null!;

    private byte[] _audioBytes = [];

    protected string ModelsFolder { get; private set; } = null!;

    protected FakeHuggingFaceHandler HuggingFace { get; } = new();

    protected SpeechHandler Speech { get; } = new();

    protected FakeLlmHandler Llm { get; } = new();

    // What the cutting finds in the generated audio: one phrase per burst.
    protected int PhraseCount => _audio.BurstCount;

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new()
    {
        [ModelCache.HTTP_CLIENT_NAME] = HuggingFace,
        ["speech"] = Speech,
        ["llm"] = Llm,
    };

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.Replace(ServiceDescriptor.Singleton<IModelCache, ModelCache>());
        services.Replace(ServiceDescriptor.Singleton<IFileTranscription, FileTranscription>());
        services.Replace(ServiceDescriptor.Singleton<ILocalSpeechSessions>(new LocalSessionsEdge(Transcribers)));
        services.Replace(ServiceDescriptor.Singleton<ISpeechTranscribers, SpeechTranscribers>());
    };

    [OneTimeSetUp]
    public void MakeTheAudioAndTheModelsFolder()
    {
        EngineRequirements.RequireFfmpeg();
        _audio = new SpokenAudioFile(40, 5);
        _audioBytes = File.ReadAllBytes(_audio.Path);
        ModelsFolder = Path.Combine(Path.GetTempPath(), $"speech-models-{Guid.NewGuid():N}");
        _before = Environment.GetEnvironmentVariable(SpeechModelFolder.FOLDER_SETTING);
        Environment.SetEnvironmentVariable(SpeechModelFolder.FOLDER_SETTING, ModelsFolder);
    }

    [OneTimeTearDown]
    public void RemoveTheAudioAndTheModelsFolder()
    {
        _audio?.Dispose();
        Environment.SetEnvironmentVariable(SpeechModelFolder.FOLDER_SETTING, _before);
        if (ModelsFolder != null && Directory.Exists(ModelsFolder))
        {
            Directory.Delete(ModelsFolder, recursive: true);
        }
    }

    // The host is shared by the tests of a class: each starts with the server switched off, nothing offered, nobody agreed to a provider,
    // no model on the instance and the stubs quiet.
    [SetUp]
    public async Task StartFromAFreshServer()
    {
        Speech.Reset();
        HuggingFace.Release();
        Llm.ClearRequests();
        Diarizer.Script(new Features.Speakers.Engine.SpeakerTurn(0, 4000, 0));
        if (Directory.Exists(ModelsFolder))
        {
            Directory.Delete(ModelsFolder, recursive: true);
        }

        await QueryAsync(async db =>
        {
            await db.SpeechModelOffers.ExecuteDeleteAsync();
            await db.CloudSpeechConsents.ExecuteDeleteAsync();
            var settings = await db.ServerSettings.SingleAsync(s => s.Id == ServerSettings.ROW_ID);
            settings.ServerTranscriptionEnabled = false;
            settings.CloudSpeechAllowed = false;
            await db.SaveChangesAsync();
            return 0;
        });
    }

    // The admin side, all through the API.

    protected async Task<TranscriptionAdminView> AdminPageAsync()
    {
        var response = await Client.GetAsync(ROUTE);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<TranscriptionAdminView>())!;
    }

    protected Task<HttpResponseMessage> AdminPutAsync(string path, object body) => Client.PutAsJsonAsync($"{ROUTE}/{path}", body);

    protected async Task TurnOnAsync(bool enabled = true)
        => (await AdminPutAsync("enabled", new SetTranscriptionEnabledRequest(enabled))).EnsureSuccessStatusCode();

    // Download is pressed and the page shows the model on this instance. The files are placed at their pinned sizes first, because a
    // download is checked against the real files' sha256 and the cache tests prove that part; what is real here is the download
    // route, the background job, the place and the live page.
    protected async Task DownloadTurboAsync()
    {
        var model = SpeechModelCatalog.Find(TURBO)!;
        Directory.CreateDirectory(SpeechModelFolder.Of(model));
        foreach (var file in model.Files)
        {
            using var placeholder = File.Create(Path.Combine(SpeechModelFolder.Of(model), file.Name));
            placeholder.SetLength(file.Bytes);
        }

        (await Client.PostAsync($"{ROUTE}/local/{TURBO}/download", null)).StatusCode.ShouldBe(HttpStatusCode.Accepted);
        await WaitAsync(async () => (await AdminPageAsync()).LocalModels.Single(m => m.Id == TURBO) is { Place: "on_instance", ProgressPct: null });
    }

    // Everything the admin does for a local model: on, download, offer, default.
    protected async Task OfferTurboAsync()
    {
        await TurnOnAsync();
        await DownloadTurboAsync();
        (await AdminPutAsync("offer", new OfferSpeechModelRequest(TURBO_REF, true))).EnsureSuccessStatusCode();
        (await AdminPutAsync("default", new SetDefaultSpeechModelRequest(TURBO_REF))).EnsureSuccessStatusCode();
    }

    // A provider in Settings › AI, allowed, added and offered as a speech model, the way the admin does it.
    protected async Task<(Guid ProviderId, string Ref)> OfferCloudAsync(bool allowed = true)
    {
        var provider = await new AiKit(Factory.Services, Clock).ProviderAsync(
            p =>
            {
                p.Kind = ProviderKind.Custom;
                p.Where = ModelWhere.Cloud;
                p.BaseUrl = PROVIDER_BASE;
                p.Name = "Speech host";
            },
            KEY);
        Llm.Respond = _ => FakeLlmHandler.Json(HttpStatusCode.OK, FakeLlmHandler.Models(CLOUD_MODEL));
        (await AdminPutAsync("cloud-allowed", new SetCloudSpeechAllowedRequest(allowed))).EnsureSuccessStatusCode();
        (await Client.PostAsJsonAsync($"{ROUTE}/cloud", new AddCloudSpeechModelRequest(provider.Id, CLOUD_MODEL))).EnsureSuccessStatusCode();
        var cloudRef = $"cloud/{provider.Id:N}/{CLOUD_MODEL}";
        (await AdminPutAsync("offer", new OfferSpeechModelRequest(cloudRef, true))).EnsureSuccessStatusCode();
        return (provider.Id, cloudRef);
    }

    // The phone side.

    protected async Task<HttpClient> MemberAsync(string name) => ClientFor(await TestUsers.ApprovedAsync($"{name}@example.test"));

    protected static Task<HttpResponseMessage> CreateForServerAsync(HttpClient phone, string key, string model)
        => phone.PostAsJsonAsync("/api/recordings", new CreateRecordingRequest(
            "mic", "Phone mic", key, "Planning", new DateTimeOffset(2026, 12, 5, 7, 15, 0, TimeSpan.Zero), 40_000, "Pixel 9", null, null, [],
            TranscribeOn: new TranscribeOnInput("server", model)));

    protected static async Task<Guid> CreatedAsync(HttpClient phone, string key, string model)
    {
        var response = await CreateForServerAsync(phone, key, model);
        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        return (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
    }

    protected async Task UploadAsync(HttpClient phone, Guid id)
        => (await PutAudioAsync(phone, id, _audioBytes, "audio/wav")).EnsureSuccessStatusCode();

    // Create, then the audio: the whole phone side of one recording.
    protected async Task<Guid> RecordedAsync(HttpClient phone, string key, string model)
    {
        var id = await CreatedAsync(phone, key, model);
        await UploadAsync(phone, id);
        return id;
    }

    protected static async Task<JsonNode> PageAsync(HttpClient phone, Guid id)
        => (await JsonOf(await phone.GetAsync($"/api/recordings/{id}")))!;

    protected static async Task<JsonNode> StatusAsync(HttpClient phone, Guid id) => (await PageAsync(phone, id))["transcription"]!;

    protected static async Task<string[]> LinesAsync(HttpClient phone, Guid id)
        => [.. (await PageAsync(phone, id))["segments"]!.AsArray().Select(s => s!["text"]!.GetValue<string>())];

    protected static async Task<TranscriptionOptionsView> OptionsAsync(HttpClient phone)
        => (await phone.GetFromJsonAsync<TranscriptionOptionsView>("/api/settings/transcription"))!;

    protected static async Task<string> ErrorOfAsync(HttpResponseMessage response) => (await JsonOf(response))!["error"]!.GetValue<string>();

    protected Task<List<LlmCall>> UsageOfAsync(Guid id) => QueryAsync(db => db.LlmCalls.AsNoTracking().Where(c => c.RecordingId == id).ToListAsync());

    // Done is written before the job's follow-ups run. Waiting for them too means a test can read the usage row, and no speakers run is
    // left for the next test to find.
    protected async Task WaitForDoneAsync(Guid id)
    {
        await WaitForAsync(id, r => r.TranscribeState == Features.Transcription.Data.TranscribeState.Done);
        await AssertUsageRowsAsync(1, id);
        await WaitForSpeakersAsync(id);
    }

    private async Task WaitForSpeakersAsync(Guid id)
        => await WaitAsync(async () => (await ReadSpeakersAsync(id)).State == Features.Speakers.Data.SpeakersState.Done);
}
