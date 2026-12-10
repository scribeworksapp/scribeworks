using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Settings;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Admin;

// Hourly: forgets people who were rejected, deletes profiles whose owner hasn't been seen for the unused months (D10), and
// deletes enrolment parts older than 30 minutes. Safe with several instances on one database: every delete is conditional, and
// an event is written only for a row this round's own delete removed.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed partial class VoiceSweep(IServiceScopeFactory scopes, TimeProvider clock, ILogger<VoiceSweep> logger) : BackgroundService
{
    public static readonly TimeSpan PERIOD = TimeSpan.FromHours(1);

    public static readonly TimeSpan PART_MAX_AGE = TimeSpan.FromMinutes(30);

    // A one-shot wait per round, not a PeriodicTimer: a FakeTimeProvider calls a periodic timer back once for every period a test
    // skips. The next wait starts before the round, so a clock that moves while a round runs is never missed.
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            var next = Task.Delay(PERIOD, clock, stoppingToken);
            try
            {
                await SweepOnceAsync(stoppingToken);
            }
            catch (Exception e) when (!stoppingToken.IsCancellationRequested)
            {
                LogRoundFailed(e);
            }

            try
            {
                await next;
            }
            catch (OperationCanceledException)
            {
                return;
            }
        }
    }

    public async Task SweepOnceAsync(CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        await ForgetRejectedAsync(db, scope.ServiceProvider.GetRequiredService<IVoiceErasure>());
        var lost = await DeleteExpiredAsync(db, cancellationToken);
        var oldest = clock.GetUtcNow() - PART_MAX_AGE;
        await db.VoiceEnrolmentChunks.Where(c => c.CreatedAt < oldest).ExecuteDeleteAsync(cancellationToken);
        await scope.ServiceProvider.GetRequiredService<VoiceAccountNotice>().TellAsync(lost, cancellationToken);
    }

    // The backstop for the call UserAccounts makes at once. The erasure tells the person itself.
    private static async Task ForgetRejectedAsync(AppDbContext db, IVoiceErasure erasure)
    {
        var rejected = await db.Users.AsNoTracking()
            .Where(u => u.State == UserState.Rejected && (db.VoiceProfiles.Any(p => p.UserId == u.Id) || db.VoiceEnrolmentChunks.Any(c => c.UserId == u.Id)))
            .Select(u => u.Id)
            .ToListAsync();
        foreach (var userId in rejected)
        {
            await erasure.ForgetUserAsync(userId);
        }
    }

    // Expired: the later of the owner's last sighting and the profile's own creation, plus the months, is past. The same test
    // goes into each delete, so a person seen since the read keeps their profile.
    private async Task<List<Guid>> DeleteExpiredAsync(AppDbContext db, CancellationToken cancellationToken)
    {
        var months = await db.ServerSettings.AsNoTracking().Where(s => s.Id == ServerSettings.ROW_ID).Select(s => s.VoiceUnusedMonths).SingleAsync(cancellationToken);
        var cutoff = clock.GetUtcNow().AddMonths(-months);
        var expired = await db.VoiceProfiles.AsNoTracking()
            .Where(p => p.CreatedAt < cutoff && !db.Users.Any(u => u.Id == p.UserId && u.LastSeenAt >= cutoff))
            .Select(p => new { p.Id, p.UserId })
            .ToListAsync(cancellationToken);

        var lost = new List<Guid>();
        foreach (var profile in expired)
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            var removed = await db.VoiceProfiles
                .Where(p => p.Id == profile.Id && p.CreatedAt < cutoff && !db.Users.Any(u => u.Id == p.UserId && u.LastSeenAt >= cutoff))
                .ExecuteDeleteAsync(cancellationToken);
            if (removed != 1)
            {
                continue;
            }

            await db.VoiceEnrolmentChunks.Where(c => c.UserId == profile.UserId).ExecuteDeleteAsync(cancellationToken);
            db.VoiceEvents.Add(new VoiceEvent { UserId = profile.UserId, Kind = VoiceEventKind.Expired, At = clock.GetUtcNow(), Client = VoiceAdmin.SERVER_CLIENT });
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            lost.Add(profile.UserId);
        }

        return lost;
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "The voice profile sweep failed; trying again next time")]
    private partial void LogRoundFailed(Exception exception);
}
