using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Summaries.Data;

// The SummaryVersions table, keyed by (RecordingId, Number). Versions go with their summary.
public sealed class SummaryVersionConfiguration : IEntityTypeConfiguration<SummaryVersion>
{
    public void Configure(EntityTypeBuilder<SummaryVersion> version)
    {
        version.HasKey(v => new { v.RecordingId, v.Number });
        version.HasOne<Summary>().WithMany().HasForeignKey(v => v.RecordingId).OnDelete(DeleteBehavior.Cascade);
        version.Property(v => v.SuggestedTitle).HasMaxLength(200);
        version.Property(v => v.Kind).HasConversion<string>();
    }
}
