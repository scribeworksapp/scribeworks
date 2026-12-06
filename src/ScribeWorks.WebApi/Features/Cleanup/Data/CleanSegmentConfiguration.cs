using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Cleanup.Data;

// The CleanSegments table, keyed by (RecordingId, Index). Segments go with their clean transcript.
public sealed class CleanSegmentConfiguration : IEntityTypeConfiguration<CleanSegment>
{
    public void Configure(EntityTypeBuilder<CleanSegment> segment)
    {
        segment.HasKey(s => new { s.RecordingId, s.Index });
        segment.HasOne<CleanTranscript>().WithMany().HasForeignKey(s => s.RecordingId).OnDelete(DeleteBehavior.Cascade);
        segment.Property(s => s.Fixes).AsJson("FixesJson");
    }
}
