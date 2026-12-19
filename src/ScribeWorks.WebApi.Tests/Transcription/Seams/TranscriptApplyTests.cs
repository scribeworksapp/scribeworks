using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup;
using ScribeWorks.WebApi.Features.Corrections.Contracts;
using ScribeWorks.WebApi.Features.Corrections.Data;
using ScribeWorks.WebApi.Features.Recordings;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Summaries;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Transcription.Seams;

// ITranscriptApply is TranscriptReplace without the owner check and without a signed-in person, so a background job can call it.
[TestFixture]
public class TranscriptApplyTests : TranscriptionFixture
{
    private readonly CapturingSummaryQueue _summaries = new();
    private readonly CapturingCleanupQueue _cleanups = new();
    private int _next;

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.Replace(ServiceDescriptor.Singleton<ISummaryQueue>(_summaries));
        services.Replace(ServiceDescriptor.Singleton<ICleanupQueue>(_cleanups));
    };

    [Test]
    public async Task ApplyAsync_WithNoSignedInPerson_ShouldRecordAServerRunReplaceTheLinesAndQueueSummaryAndCleanupAgain()
    {
        var id = await CreateAsync(Client, NewRequest($"apply-{Interlocked.Increment(ref _next)}"));
        _summaries.Clear();
        _cleanups.Clear();
        var request = new ReplaceTranscriptRequest(
            "server", "en", "fake-local", null, null,
            [new SegmentInput(0, 5_000, "the server heard this"), new SegmentInput(5_000, 9_000, "and this")],
            Transcription: new TranscriptionDetailsInput { TranscribingMs = 4_200 });

        await ApplyInNewScopeAsync(id, request, null);

        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.RecordingSegments.Where(s => s.RecordingId == id).OrderBy(s => s.Index).Select(s => s.Text).ToListAsync())
            .ShouldBe(["the server heard this", "and this"]);
        var run = await db.TranscriptionRuns.Where(r => r.RecordingId == id).OrderByDescending(r => r.CreatedAt).FirstAsync();
        (run.Source, run.TranscribingMs).ShouldBe((TranscriptionRunSource.Server, 4_200));
        _summaries.Jobs.Select(j => (j.RecordingId, j.RequestedByUserId)).ShouldBe([(id, null)]);
        _cleanups.Jobs.Select(j => (j.RecordingId, j.RequestedByUserId)).ShouldBe([(id, null)]);
    }

    [Test]
    public async Task ApplyAsync_OnADeletedRecording_ShouldThrowNotFoundAndChangeNothing()
    {
        var id = await CreateAsync(Client, NewRequest($"apply-{Interlocked.Increment(ref _next)}"));
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Recordings.Where(r => r.Id == id).ExecuteUpdateAsync(set => set.SetProperty(r => r.DeletedAt, Clock.GetUtcNow()));
        }

        var request = new ReplaceTranscriptRequest(null, "en", null, null, null, [new SegmentInput(0, 1_000, "late words")]);
        await Should.ThrowAsync<NotFoundException>(ApplyInNewScopeAsync(id, request, null));

        using var check = Factory.Services.CreateScope();
        var rows = check.ServiceProvider.GetRequiredService<AppDbContext>();
        (await rows.RecordingSegments.AnyAsync(s => s.RecordingId == id && s.Text == "late words")).ShouldBeFalse();
    }

    // A job's own scope: nobody is signed in, and the recording is read by its id.
    private async Task ApplyInNewScopeAsync(Guid id, ReplaceTranscriptRequest request, Guid? requestedBy)
    {
        using var scope = Factory.Services.CreateScope();
        var recording = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Recordings.SingleAsync(r => r.Id == id);
        await scope.ServiceProvider.GetRequiredService<ITranscriptApply>().ApplyAsync(recording, request, TranscriptionRunSource.Server, requestedBy);
    }

    private sealed class CapturingSummaryQueue : ISummaryQueue
    {
        private readonly List<SummaryJob> _jobs = [];

        public IReadOnlyList<SummaryJob> Jobs
        {
            get
            {
                lock (_jobs)
                {
                    return [.. _jobs];
                }
            }
        }

        public void Clear()
        {
            lock (_jobs)
            {
                _jobs.Clear();
            }
        }

        public Task EnqueueAsync(SummaryJob job)
        {
            lock (_jobs)
            {
                _jobs.Add(job);
            }

            return Task.CompletedTask;
        }

        public Task CancelBackfillAsync() => Task.CompletedTask;
    }

    private sealed class CapturingCleanupQueue : ICleanupQueue
    {
        private readonly List<CleanupJob> _jobs = [];

        public IReadOnlyList<CleanupJob> Jobs
        {
            get
            {
                lock (_jobs)
                {
                    return [.. _jobs];
                }
            }
        }

        public void Clear()
        {
            lock (_jobs)
            {
                _jobs.Clear();
            }
        }

        public Task EnqueueAsync(CleanupJob job)
        {
            lock (_jobs)
            {
                _jobs.Add(job);
            }

            return Task.CompletedTask;
        }
    }
}
