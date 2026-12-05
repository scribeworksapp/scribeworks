using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Summaries.Data;

// The SummaryParts table, keyed by (RecordingId, Index). Parts go with their summary.
public sealed class SummaryPartConfiguration : IEntityTypeConfiguration<SummaryPart>
{
    public void Configure(EntityTypeBuilder<SummaryPart> part)
    {
        part.HasKey(p => new { p.RecordingId, p.Index });
        part.HasOne<Summary>().WithMany().HasForeignKey(p => p.RecordingId).OnDelete(DeleteBehavior.Cascade);
    }
}
