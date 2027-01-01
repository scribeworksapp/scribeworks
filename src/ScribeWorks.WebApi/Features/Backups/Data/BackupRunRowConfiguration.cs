using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Backups.Data;

// The three unique indexes keep several instances honest: one running row, one queued row, one row per scheduled time.
public sealed class BackupRunRowConfiguration : IEntityTypeConfiguration<BackupRunRow>
{
    public void Configure(EntityTypeBuilder<BackupRunRow> run)
    {
        run.ToTable("BackupRuns");
        run.HasKey(r => r.Id);
        run.Property(r => r.Id).ValueGeneratedNever();
        run.Property(r => r.TriggerKind).HasConversion<string>();
        run.Property(r => r.State).HasConversion<string>();
        run.HasIndex(r => r.State, "IX_BackupRuns_OneRunning").IsUnique().HasFilter("\"State\" = 'Running'");
        run.HasIndex(r => r.State, "IX_BackupRuns_OneQueued").IsUnique().HasFilter("\"State\" = 'Queued'");
        run.HasIndex(r => r.ScheduledFor, "IX_BackupRuns_Occurrence").IsUnique().HasFilter("\"ScheduledFor\" IS NOT NULL");
    }
}
