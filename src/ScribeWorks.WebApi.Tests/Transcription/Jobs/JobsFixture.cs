using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Features.Transcription;
using ScribeWorks.WebApi.Features.Transcription.Data;
using ScribeWorks.WebApi.Tests.Webhooks;

namespace ScribeWorks.WebApi.Tests.Transcription.Jobs;

// The host for the runner's tests. Summary and clean-up queues and the event outlet are captured, so a test reads what a run asked
// for without those jobs running behind it. A seeded recording is one the phone uploaded with audio and no speakers run, set to
// Queued the way the create route will leave it.
public abstract class JobsFixture : TranscriptionFixture
{
    protected const string MODEL = "local/whisper-large-v3-turbo-int8";

    private static int _next;

    protected CapturedJobs Jobs { get; } = new();

    // Sits in front of the real apply: a test makes it refuse as busy, or change the row right after it.
    protected ApplyHooks Apply { get; } = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.Replace(ServiceDescriptor.Singleton<ISummaryQueue>(Jobs));
        services.Replace(ServiceDescriptor.Singleton<ICleanupQueue>(Jobs));
        services.Replace(ServiceDescriptor.Scoped<ITranscriptApply>(sp => new HookedApply(ActivatorUtilities.CreateInstance<TranscriptApply>(sp), Apply)));
        services.WithoutWebhookOutlet().AddSingleton<IEventOutlet>(Jobs);
    };

    [SetUp]
    public void ResetJobs()
    {
        Jobs.Clear();
        Apply.Reset();
        Diarizer.Release();
    }

    // The host and its clock are shared by every test of a class, so nothing may be left waiting for the next test to find: every job
    // still in the queue is dropped, and the clock moves past the longest wait a run can be sitting in, so a run stuck in one sees the
    // job is gone and ends.
    [TearDown]
    public async Task SettleTheRunner()
    {
        FileRuns.Release();
        Apply.RefuseAsBusy(0);
        await QueryAsync(async db => await db.Recordings
            .Where(r => r.TranscribeState == TranscribeState.Queued || r.TranscribeState == TranscribeState.Running)
            .ExecuteUpdateAsync(set => set.SetProperty(r => r.TranscribeState, TranscribeState.None).SetProperty(r => r.TranscribeClaimedBy, (string?)null)));
        Clock.Advance(TimeSpan.FromSeconds(15));
    }

    // Seeds a recording that has audio, lines from an upload (unless noLines), no speakers run and a transcription waiting.
    protected async Task<Guid> SeedAsync(
        TranscribeState state = TranscribeState.Queued,
        bool noLines = false,
        TimeSpan? dueIn = null,
        string? claimedBy = null,
        TimeSpan? leaseIn = null,
        int attempts = 0,
        IReadOnlyList<RecordingLanguageSpan>? languages = null)
    {
        var id = await CreateAsync(Client, NewRequest($"job-{Interlocked.Increment(ref _next)}"));
        (await PutAudioAsync(Client, id, new byte[2048])).EnsureSuccessStatusCode();
        await WaitAsync(async () => (await ReadSpeakersAsync(id)).State is not (SpeakersState.Queued or SpeakersState.Running));
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        if (noLines)
        {
            await db.RecordingSegments.Where(s => s.RecordingId == id).ExecuteDeleteAsync();
        }

        var now = Clock.GetUtcNow();
        await db.Recordings.Where(r => r.Id == id).ExecuteUpdateAsync(set => set
            .SetProperty(r => r.SpeakersState, SpeakersState.None)
            .SetProperty(r => r.TranscribeState, state)
            .SetProperty(r => r.TranscribeModel, MODEL)
            .SetProperty(r => r.TranscribeAttempts, attempts)
            .SetProperty(r => r.TranscribeQueuedAt, now + (dueIn ?? TimeSpan.Zero))
            .SetProperty(r => r.TranscribeClaimedBy, claimedBy)
            .SetProperty(r => r.TranscribeLeaseUntil, leaseIn is { } lease ? now + lease : (DateTimeOffset?)null));
        if (languages != null)
        {
            var row = await db.Recordings.SingleAsync(r => r.Id == id);
            row.Languages = languages;
            await db.SaveChangesAsync();
        }

        Jobs.Clear();
        return id;
    }

    protected void Wake() => Factory.Services.GetRequiredService<TranscriptionSignal>().Wake();

    protected async Task<Recording> ReadAsync(Guid id)
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Recordings.AsNoTracking().SingleAsync(r => r.Id == id);
    }

    protected async Task<T> QueryAsync<T>(Func<AppDbContext, Task<T>> query)
    {
        using var scope = Factory.Services.CreateScope();
        return await query(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    protected async Task<Recording> WaitForAsync(Guid id, Func<Recording, bool> condition)
    {
        await WaitAsync(async () => condition(await ReadAsync(id)));
        return await ReadAsync(id);
    }

    // The one place a wait is fine: a short, bounded loop on what the database says, on the real clock.
    protected static async Task WaitAsync(Func<Task<bool>> condition)
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        while (!await condition())
        {
            try
            {
                await Task.Delay(20, deadline.Token);
            }
            catch (OperationCanceledException)
            {
                throw new ShouldAssertException("the condition did not become true in time");
            }
        }
    }
}
