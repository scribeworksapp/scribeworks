using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Ai.Routing;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Engine;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Transcription.Jobs;
using ScribeWorks.WebApi.Tests.Events;

namespace ScribeWorks.WebApi.Tests.Transcription.Requests;

// The host for create-for-the-server, ask-again and the page's status. Arranging the admin's offers and reading the queue columns
// go straight to the database, because the admin API for them belongs to other tasks; everything else goes through the API.
public abstract class ServerRequestsFixture : TranscriptionFixture
{
    protected const string TURBO = "local/whisper-large-v3-turbo-int8";

    protected const string COHERE = "local/cohere-transcribe-v1-int8";

    protected static readonly Guid ProviderId = new("6f1d3c52-a8e4-4b0f-9a7d-2b6c1e5f4a30");

    protected static readonly string CloudRef = $"cloud/{ProviderId:N}/openai/whisper-1";

    protected CapturingOutlet Outlet { get; } = new();

    protected override bool UseFakeSpeakerResults => true;

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.AddSingleton<IEventOutlet>(Outlet);
        // No runner: these tests read what a request left in the queue, and it would take the job away.
        services.Remove(services.Single(d => d.ServiceType == typeof(IHostedService) && d.ImplementationType == typeof(TranscriptionJobRunner)));
    };

    // The host is shared by the tests of a class, so each test starts with no offers and nothing in the server's queue.
    [SetUp]
    public async Task ResetServerRequests()
    {
        Outlet.Clear();
        Diarizer.Script(new SpeakerTurn(0, 4000, 0));
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.SpeechModelOffers.ExecuteDeleteAsync();
        await db.CloudSpeechConsents.ExecuteDeleteAsync();
        await db.Recordings.Where(r => r.TranscribeState != TranscribeState.None).ExecuteUpdateAsync(set => set.SetProperty(r => r.TranscribeState, TranscribeState.None));
    }

    // The admin switch on and these refs offered; the first is the default unless one is named.
    protected Task OfferAsync(bool enabled, bool cloudAllowed, string? defaultRef, params string[] refs) => ChangeDbAsync(async db =>
    {
        var settings = await db.ServerSettings.SingleAsync(s => s.Id == ServerSettings.ROW_ID);
        settings.ServerTranscriptionEnabled = enabled;
        settings.CloudSpeechAllowed = cloudAllowed;
        if (refs.Contains(CloudRef) && !await db.LlmProviders.AnyAsync(p => p.Id == ProviderId))
        {
            db.LlmProviders.Add(new LlmProvider
            {
                Id = ProviderId,
                Name = "Speech host",
                Kind = ProviderKind.Custom,
                Where = ModelWhere.Cloud,
                BaseUrl = "https://speech.example.test/v1",
                StatusSince = Clock.GetUtcNow(),
            });
        }

        foreach (var offered in refs)
        {
            var isCloud = offered.StartsWith("cloud/", StringComparison.Ordinal);
            db.SpeechModelOffers.Add(new SpeechModelOffer
            {
                Ref = offered,
                IsCloud = isCloud,
                ProviderId = isCloud ? ProviderId : null,
                ModelId = isCloud ? "openai/whisper-1" : offered["local/".Length..],
                Label = isCloud ? "Whisper (OpenAI)" : offered,
                Offered = true,
                IsDefault = offered == defaultRef,
                AddedAt = Clock.GetUtcNow(),
            });
        }
    });

    // The signed-in person agreed to send audio to the cloud provider.
    protected async Task ConsentAsync()
    {
        var email = await TestUsers.AdminAsync();
        await ChangeDbAsync(async db => db.CloudSpeechConsents.Add(new CloudSpeechConsent
        {
            UserId = await db.Users.Where(u => u.Email == email).Select(u => u.Id).SingleAsync(),
            ProviderId = ProviderId,
            At = Clock.GetUtcNow(),
        }));
    }

    protected static Task<HttpResponseMessage> CreateForServerAsync(HttpClient client, string key, string model = TURBO)
        => client.PostAsJsonAsync("/api/recordings", new CreateRecordingRequest(
            "mic", "Phone mic", key, "Planning", new DateTimeOffset(2026, 12, 5, 7, 15, 0, TimeSpan.Zero), 60_000, "Pixel 9", null, null, [],
            TranscribeOn: new TranscribeOnInput("server", model)));

    protected async Task<Guid> CreatedForServerAsync(string key, string model = TURBO, HttpClient? client = null)
    {
        var response = await CreateForServerAsync(client ?? Client, key, model);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
    }

    protected async Task<Guid> QueuedForServerAsync(string key, HttpClient? client = null)
    {
        var id = await CreatedForServerAsync(key, client: client);
        (await PutAudioAsync(client ?? Client, id, new byte[2048])).EnsureSuccessStatusCode();
        return id;
    }

    protected static Task<HttpResponseMessage> AskAsync(HttpClient client, Guid id, string? model = null)
        => client.PostAsJsonAsync($"/api/recordings/{id}/transcription", new TranscribeOnServerRequest(model));

    protected static async Task<JsonNode> TranscriptionOfAsync(HttpClient client, Guid id)
        => (await JsonOf(await client.GetAsync($"/api/recordings/{id}")))!["transcription"]!;

    protected async Task<Recording> RowAsync(Guid id)
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Recordings.AsNoTracking().SingleAsync(r => r.Id == id);
    }

    protected Task SetTranscribeAsync(Guid id, TranscribeState state) => ChangeDbAsync(async db =>
        (await db.Recordings.SingleAsync(r => r.Id == id)).TranscribeState = state);

    protected async Task ChangeDbAsync(Func<AppDbContext, Task> change)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await change(db);
        await db.SaveChangesAsync();
    }
}
