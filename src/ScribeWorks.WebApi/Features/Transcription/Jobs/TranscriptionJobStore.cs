using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Transcription.Data;

namespace ScribeWorks.WebApi.Features.Transcription.Jobs;

// Every write the transcription runner makes to a recording's job columns. Each one is a single conditional ExecuteUpdateAsync, so
// two instances can never both win, and a runner that has lost its lease (another instance claimed the recording after it ran out)
// changes nothing: every write below names the claimer and the Running state in its condition, and says whether it was applied.
[RegisterSingleton]
public sealed class TranscriptionJobStore(IServiceScopeFactory scopes, TimeProvider clock)
{
    public static readonly TimeSpan LEASE = TimeSpan.FromMinutes(2);

    // What the runner should look at: the oldest job that can be claimed now, and when the next waiting one becomes due.
    public async Task<NextJob> NextAsync(CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var now = clock.GetUtcNow();
        var open = await db.Recordings.AsNoTracking()
            .Where(r => r.DeletedAt == null && r.AudioBlobKey != null && (r.TranscribeState == TranscribeState.Queued || r.TranscribeState == TranscribeState.Running))
            .Select(r => new { r.Id, r.TranscribeState, r.TranscribeQueuedAt, r.TranscribeLeaseUntil })
            .ToListAsync(ct);
        // The same rule as the claim's: a row it would refuse must not be offered, or the runner would ask again and again.
        // Compared in memory so nothing depends on how a database sorts or compares a DateTimeOffset.
        var due = open
            .Where(r => r.TranscribeState == TranscribeState.Queued
                ? (r.TranscribeQueuedAt ?? DateTimeOffset.MinValue) <= now
                : r.TranscribeLeaseUntil < now)
            .OrderBy(r => r.TranscribeQueuedAt ?? DateTimeOffset.MinValue).ThenBy(r => r.Id)
            .Select(r => (Guid?)r.Id)
            .FirstOrDefault();
        var later = open
            .Where(r => r.TranscribeState == TranscribeState.Queued && (r.TranscribeQueuedAt ?? DateTimeOffset.MinValue) > now)
            .Select(r => r.TranscribeQueuedAt)
            .Min();
        return new NextJob(due, later);
    }

    // K10's claim: one statement, so one row affected means the job is ours.
    public async Task<bool> ClaimAsync(Guid id, string instance, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var now = clock.GetUtcNow();
        var until = now + LEASE;
        var claimed = await db.Recordings
            .Where(r => r.Id == id && r.DeletedAt == null && (r.TranscribeState == TranscribeState.Queued || (r.TranscribeState == TranscribeState.Running && r.TranscribeLeaseUntil < now)))
            .ExecuteUpdateAsync(set => set
                .SetProperty(r => r.TranscribeState, TranscribeState.Running)
                .SetProperty(r => r.TranscribeClaimedBy, instance)
                .SetProperty(r => r.TranscribeLeaseUntil, until)
                .SetProperty(r => r.TranscribeProgress, 0)
                .SetProperty(r => r.TranscribeError, (string?)null), ct);
        return claimed == 1;
    }

    // Extends the lease. False when the job is no longer ours.
    public async Task<bool> RenewAsync(Guid id, string instance, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var until = clock.GetUtcNow() + LEASE;
        return await Owned(db, id, instance).ExecuteUpdateAsync(set => set.SetProperty(r => r.TranscribeLeaseUntil, until), ct) == 1;
    }

    public async Task<bool> ProgressAsync(Guid id, string instance, int pct, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await Owned(db, id, instance).ExecuteUpdateAsync(set => set.SetProperty(r => r.TranscribeProgress, pct), ct) == 1;
    }

    // First failure: back in the queue, not before the given time.
    public async Task<bool> RequeueAsync(Guid id, string instance, DateTimeOffset notBefore, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await Owned(db, id, instance).ExecuteUpdateAsync(set => set
            .SetProperty(r => r.TranscribeState, TranscribeState.Queued)
            .SetProperty(r => r.TranscribeAttempts, 1)
            .SetProperty(r => r.TranscribeQueuedAt, notBefore)
            .SetProperty(r => r.TranscribeProgress, 0)
            .SetProperty(r => r.TranscribeClaimedBy, (string?)null)
            .SetProperty(r => r.TranscribeLeaseUntil, (DateTimeOffset?)null), ct) == 1;
    }

    public async Task<bool> FailAsync(Guid id, string instance, int attempts, string error, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await Owned(db, id, instance).ExecuteUpdateAsync(set => set
            .SetProperty(r => r.TranscribeState, TranscribeState.Failed)
            .SetProperty(r => r.TranscribeAttempts, attempts)
            .SetProperty(r => r.TranscribeError, error)
            .SetProperty(r => r.TranscribeClaimedBy, (string?)null)
            .SetProperty(r => r.TranscribeLeaseUntil, (DateTimeOffset?)null), ct) == 1;
    }

    public async Task<bool> CompleteAsync(Guid id, string instance, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await Owned(db, id, instance).ExecuteUpdateAsync(set => set
            .SetProperty(r => r.TranscribeState, TranscribeState.Done)
            .SetProperty(r => r.TranscribeProgress, 100)
            .SetProperty(r => r.TranscribeError, (string?)null)
            .SetProperty(r => r.TranscribeClaimedBy, (string?)null)
            .SetProperty(r => r.TranscribeLeaseUntil, (DateTimeOffset?)null), ct) == 1;
    }

    private static IQueryable<Recording> Owned(AppDbContext db, Guid id, string instance)
        => db.Recordings.Where(r => r.Id == id && r.TranscribeState == TranscribeState.Running && r.TranscribeClaimedBy == instance);
}

// Due is the job to take now; NextDueAt is when a re-queued job becomes claimable, so the runner knows when to look again.
public sealed record NextJob(Guid? Due, DateTimeOffset? NextDueAt);
