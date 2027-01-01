using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Backups.Data;
using ShipLean.Backups;

namespace ScribeWorks.WebApi.Tests.Backups;

// K2: what the migrated database itself refuses. Rows are added straight to it, because that is the thing under test.
[TestFixture]
public class BackupsSchemaTests : ApiTestFixture
{
    private static readonly DateTimeOffset SCHEDULED = new(2027, 1, 1, 2, 0, 0, TimeSpan.Zero);

    [TearDown]
    public async Task RemoveRows()
    {
        using var scope = Factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().BackupRuns.ExecuteDeleteAsync();
    }

    [TestCase(BackupRunState.Running)]
    [TestCase(BackupRunState.Queued)]
    public async Task BackupRuns_WhenASecondRowIsInTheState_ShouldBeRefused(BackupRunState state)
    {
        await AddAsync(state);

        await Should.ThrowAsync<DbUpdateException>(() => AddAsync(state));
    }

    [Test]
    public async Task BackupRuns_WhenAScheduledTimeHasARow_ShouldRefuseASecondOne()
    {
        await AddAsync(BackupRunState.Succeeded, SCHEDULED);

        await Should.ThrowAsync<DbUpdateException>(() => AddAsync(BackupRunState.Failed, SCHEDULED));
    }

    [Test]
    public async Task BackupRuns_WhenRowsHaveEndedAndHaveNoScheduledTime_ShouldTakeThemAll()
    {
        await AddAsync(BackupRunState.Succeeded);

        await Should.NotThrowAsync(() => AddAsync(BackupRunState.Succeeded));
        await Should.NotThrowAsync(() => AddAsync(BackupRunState.Running));
        await Should.NotThrowAsync(() => AddAsync(BackupRunState.Queued));
    }

    private async Task AddAsync(BackupRunState state, DateTimeOffset? scheduledFor = null)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.BackupRuns.Add(new BackupRunRow
        {
            Id = Guid.NewGuid(),
            TriggerKind = BackupTriggerKind.Manual,
            State = state,
            ScheduledFor = scheduledFor,
            StartedAt = SCHEDULED,
            Host = "test-host",
        });
        await db.SaveChangesAsync();
    }
}
