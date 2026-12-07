using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Data;

namespace ScribeWorks.WebApi.Tests.Sharing;

// When armed for a link-share insert, seeds the competing row once through another context so the real save hits the unique
// index and RecordingAccess runs its read-back path.
public sealed class RecordingShareInsertCollisionInterceptor(
    IServiceScopeFactory scopes,
    RecordingShareInsertCollisionHarness harness,
    TimeProvider clock) : SaveChangesInterceptor
{
    private static readonly AsyncLocal<int> CompetingDepth = new();

    public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData,
        InterceptionResult<int> result,
        CancellationToken cancellationToken = default)
    {
        if (harness.RecordingId is null
            || harness.Fired
            || CompetingDepth.Value > 0
            || eventData.Context is not AppDbContext db)
        {
            return await base.SavingChangesAsync(eventData, result, cancellationToken);
        }

        foreach (var share in PendingLinkShares(db))
        {
            if (!harness.IsArmed(share.RecordingId, share.UserId))
            {
                continue;
            }

            await SeedCompetingRowAsync(share, cancellationToken);
            harness.Fired = true;
            break;
        }

        return await base.SavingChangesAsync(eventData, result, cancellationToken);
    }

    private static IEnumerable<RecordingShare> PendingLinkShares(AppDbContext db)
        => db.ChangeTracker.Entries<RecordingShare>()
            .Where(e => e.State == EntityState.Added && e.Entity.Via == ShareVia.Link)
            .Select(e => e.Entity);

    private async Task SeedCompetingRowAsync(RecordingShare template, CancellationToken cancellationToken)
    {
        CompetingDepth.Value++;
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var other = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var exists = await other.RecordingShares.AsNoTracking()
                .AnyAsync(s => s.RecordingId == template.RecordingId && s.UserId == template.UserId, cancellationToken);
            if (exists)
            {
                return;
            }

            var createdAt = harness.SeededCreatedAt ?? clock.GetUtcNow();
            var id = harness.SeededShareId == Guid.Empty ? Guid.NewGuid() : harness.SeededShareId;
            var staleVisit = harness.SeededLastOpenedAt ?? createdAt.AddDays(-14);
            other.RecordingShares.Add(new RecordingShare
            {
                Id = id,
                RecordingId = template.RecordingId,
                UserId = template.UserId,
                Via = ShareVia.Link,
                CreatedAt = createdAt,
                LastOpenedAt = staleVisit,
                HiddenAt = harness.SeededHiddenAt ?? createdAt.AddDays(-7),
            });
            await other.SaveChangesAsync(cancellationToken);
        }
        finally
        {
            CompetingDepth.Value--;
        }
    }
}