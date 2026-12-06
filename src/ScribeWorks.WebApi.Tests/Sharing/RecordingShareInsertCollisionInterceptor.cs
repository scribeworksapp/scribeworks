using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Data;

namespace ScribeWorks.WebApi.Tests.Sharing;

// Before a link-share insert is sent, inserts the same (RecordingId, UserId) through another context so the real save
// hits the unique index and RecordingAccess runs its read-back path.
public sealed class RecordingShareInsertCollisionInterceptor(IServiceScopeFactory scopes, TimeProvider clock) : SaveChangesInterceptor
{
  private static readonly AsyncLocal<int> CompetingDepth = new();

  public static bool Enabled { get; set; }

  public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
      DbContextEventData eventData,
      InterceptionResult<int> result,
      CancellationToken cancellationToken = default)
  {
    if (!Enabled || CompetingDepth.Value > 0 || eventData.Context is not AppDbContext db)
    {
      return await base.SavingChangesAsync(eventData, result, cancellationToken);
    }

    foreach (var share in PendingLinkShares(db))
    {
      await CompeteAsync(share, cancellationToken);
    }

    return await base.SavingChangesAsync(eventData, result, cancellationToken);
  }

  private static IEnumerable<RecordingShare> PendingLinkShares(AppDbContext db)
      => db.ChangeTracker.Entries<RecordingShare>()
          .Where(e => e.State == EntityState.Added && e.Entity.Via == ShareVia.Link)
          .Select(e => e.Entity);

  private async Task CompeteAsync(RecordingShare template, CancellationToken cancellationToken)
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

      var now = clock.GetUtcNow();
      other.RecordingShares.Add(new RecordingShare
      {
        Id = Guid.NewGuid(),
        RecordingId = template.RecordingId,
        UserId = template.UserId,
        Via = ShareVia.Link,
        CreatedAt = now,
        LastOpenedAt = now,
      });
      await other.SaveChangesAsync(cancellationToken);
    }
    finally
    {
      CompetingDepth.Value--;
    }
  }
}