using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.Transcription.Contracts;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Features.Transcription.Files;
using ScribeWorks.WebApi.Features.Transcription.Jobs;
using ScribeWorks.WebApi.Features.Ai.Data;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Recordings.Contracts;

namespace ScribeWorks.WebApi.Tests.Transcription.Admin;

// The host for the admin page's local side. The signed-in Client is the admin. Downloads and the memory limit are fakes the test
// sets; offers, the switch and the queue are read and arranged in the database.
public abstract class LocalAdminFixture : TranscriptionFixture
{
    protected const string ROUTE = "/api/admin/transcription";

    protected const string TURBO = "whisper-large-v3-turbo-int8";

    protected const string COHERE = "cohere-transcribe-v1-int8";

    protected const string PARAKEET = "parakeet-tdt-0.6b-v3-int8";

    protected const long GB_1_5 = 1_500_000_000;

    protected static readonly Guid ProviderId = new("6f1d3c52-a8e4-4b0f-9a7d-2b6c1e5f4a30");

    protected static readonly string CloudRef = $"cloud/{ProviderId:N}/openai/whisper-1";

    private LocalFakeModelDownloads? _downloads;

    protected LocalFakeModelDownloads Downloads => _downloads ??= new LocalFakeModelDownloads(ModelFiles);

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.Replace(ServiceDescriptor.Singleton<IModelDownloads>(Downloads));
        // No runner: it would take the queued recordings these tests count.
        services.Remove(services.Single(d => d.ServiceType == typeof(IHostedService) && d.ImplementationType == typeof(TranscriptionJobRunner)));
    };

    [SetUp]
    public async Task ResetLocalAdmin()
    {
        Downloads.Reset();
        await ChangeDbAsync(async db =>
        {
            await db.SpeechModelOffers.ExecuteDeleteAsync();
            await db.LlmCalls.Where(c => c.Task == Features.Ai.Routing.LlmTask.Transcription).ExecuteDeleteAsync();
            await db.TranscriptionRuns.ExecuteDeleteAsync();
            await db.Recordings.ExecuteUpdateAsync(set => set
                .SetProperty(r => r.TranscribeState, TranscribeState.None)
                .SetProperty(r => r.TranscribeClaimedBy, (string?)null)
                .SetProperty(r => r.TranscribeLeaseUntil, (DateTimeOffset?)null));
            var settings = await db.ServerSettings.SingleAsync(s => s.Id == ServerSettings.ROW_ID);
            settings.ServerTranscriptionEnabled = false;
            settings.ServerTranscriptionChangedAt = null;
        });
    }

    protected async Task ChangeDbAsync(Func<AppDbContext, Task> change)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await change(db);
        await db.SaveChangesAsync();
    }

    protected async Task<T> ReadDbAsync<T>(Func<AppDbContext, Task<T>> read)
    {
        using var scope = Factory.Services.CreateScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    protected Task<HttpResponseMessage> OfferAsync(string modelRef, bool offered) => Client.PutAsJsonAsync($"{ROUTE}/offer", new OfferSpeechModelRequest(modelRef, offered));

    protected Task<HttpResponseMessage> DefaultAsync(string modelRef) => Client.PutAsJsonAsync($"{ROUTE}/default", new SetDefaultSpeechModelRequest(modelRef));

    protected async Task<TranscriptionAdminView> PageAsync()
    {
        var response = await Client.GetAsync(ROUTE);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<TranscriptionAdminView>())!;
    }

    protected static async Task<string> ErrorOfAsync(HttpResponseMessage response)
        => (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>();

    protected Task<List<SpeechModelOffer>> OffersAsync() => ReadDbAsync(db => db.SpeechModelOffers.AsNoTracking().OrderBy(o => o.Ref).ToListAsync());

    // A cloud model the admin already added, which the offer and default writes reach by its ref.
    protected Task AddCloudOfferAsync(bool offered = false) => ChangeDbAsync(db =>
    {
        db.SpeechModelOffers.Add(new SpeechModelOffer
        {
            Ref = CloudRef,
            IsCloud = true,
            ProviderId = ProviderId,
            ModelId = "openai/whisper-1",
            Label = "Whisper",
            Offered = offered,
            AddedAt = Clock.GetUtcNow(),
        });
        return Task.CompletedTask;
    });

    protected void OnInstance(params string[] ids)
    {
        foreach (var id in ids)
        {
            ModelFiles.SetPlace(id, ModelPlace.OnInstance);
        }
    }

    protected async Task<Guid> NewRecordingAsync(string key)
    {
        var response = await Client.PostAsJsonAsync("/api/recordings", new CreateRecordingRequest(
            "mic", "Phone mic", key, "Planning", new DateTimeOffset(2026, 12, 5, 7, 15, 0, TimeSpan.Zero), 60_000, "Pixel 9", null, null, []));
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
    }
}
