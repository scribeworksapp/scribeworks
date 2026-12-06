using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Cleanup.Pipeline;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Tests.Speakers;

namespace ScribeWorks.WebApi.Tests.Cleanup.Pipeline;

// The real queue, worker and runner on a real host, with the engine swapped for a fake and the live events recorded. Recordings
// are made over HTTP with no model set, so the upload queues nothing; a test seeds the row a job would have, or enqueues one.
public abstract class PipelineFixture : CleanupFixture
{
    private int _made;

    protected FakeCleanupEngine Engine { get; } = new();

    protected RecordingLiveEvents Live { get; } = new();

    protected ICleanupQueue Queue => Factory.Services.GetRequiredService<ICleanupQueue>();

    protected CleanupWork Work => Factory.Services.GetRequiredService<CleanupWork>();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.RemoveAll<ICleanupEngine>();
        services.AddSingleton<ICleanupEngine>(Engine);
        services.RemoveAll<ILiveEvents>();
        services.AddSingleton<ILiveEvents>(Live);
    };

    [SetUp]
    public async Task ResetEngine()
    {
        Engine.Reset();
        await Work.WhenIdleAsync();
    }

    protected Task<Guid> OwnerAsync() => Seed.UserIdAsync(ADMIN_EMAIL);

    protected async Task<Guid> RecordingAsync(int segments = 4)
    {
        var setup = Settings.Setup;
        Settings.Setup = setup with { Endpoint = null };
        try
        {
            var request = new CreateRecordingRequest(
                "plaud", "Plaud NotePin", $"pipeline-{Interlocked.Increment(ref _made)}", "Weekly planning",
                new DateTimeOffset(2026, 12, 5, 7, 15, 0, TimeSpan.FromHours(7)), 60_000, "Pixel 9", "en", "whisper-small",
                [.. Enumerable.Range(0, segments).Select(i => new SegmentInput(i * 1000, (i + 1) * 1000, $"raw {i}"))]);
            var response = await Client.PostAsJsonAsync("/api/recordings", request);
            response.EnsureSuccessStatusCode();
            return (await response.Content.ReadFromJsonAsync<CreateRecordingResponse>())!.Id;
        }
        finally
        {
            Settings.Setup = setup;
        }
    }

    protected async Task RunAsync(Guid recordingId, int? partIndex = null)
    {
        using var scope = Factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<ICleanupJobRunner>().RunAsync(recordingId, partIndex, CancellationToken.None);
    }

    protected async Task<List<VocabularyApplication>> ApplicationsAsync(Guid recordingId)
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().VocabularyApplications.AsNoTracking()
            .Where(a => a.RecordingId == recordingId).ToListAsync();
    }

    // A job queued on a recording that already has clean text: the row goes back to Queued and its segments stay.
    protected async Task RequeueAsync(Guid recordingId, Action<CleanTranscript>? change = null)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.CleanTranscripts.SingleAsync(t => t.RecordingId == recordingId);
        row.State = CleanTranscriptState.Queued;
        row.StartedAt = null;
        change?.Invoke(row);
        await db.SaveChangesAsync();
    }

    protected static CleanSegment Old(int index, string text = "old") => new() { Index = index, Text = text };
}
