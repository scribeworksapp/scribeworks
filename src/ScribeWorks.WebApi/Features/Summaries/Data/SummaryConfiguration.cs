using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Summaries.Data;

// The Summaries table, keyed by recording. Recordings are soft-deleted, so the key is Restrict. The (State, QueuedAt) index
// serves the worker's "oldest queued first" and the list filters. Template columns are snapshots, not foreign keys.
public sealed class SummaryConfiguration : IEntityTypeConfiguration<Summary>
{
    public void Configure(EntityTypeBuilder<Summary> summary)
    {
        summary.HasKey(s => s.RecordingId);
        summary.HasOne<Recording>().WithOne().HasForeignKey<Summary>(s => s.RecordingId).OnDelete(DeleteBehavior.Restrict);
        summary.HasIndex(s => new { s.State, s.QueuedAt });
        summary.Property(s => s.State).HasConversion<string>();
        summary.Property(s => s.Reason).HasConversion<string>();
    }
}
