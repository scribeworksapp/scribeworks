using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Speakers.Data;

namespace ScribeWorks.WebApi.Features.Recordings.Data;

// The RecordingSegments table, keyed by (RecordingId, Index). Recordings are soft-deleted, so the key is Restrict.
public sealed class RecordingSegmentConfiguration : IEntityTypeConfiguration<RecordingSegment>
{
    public void Configure(EntityTypeBuilder<RecordingSegment> segment)
    {
        segment.HasKey(s => new { s.RecordingId, s.Index });
        segment.Property(s => s.Language).HasMaxLength(RecordingSegment.LANGUAGE_MAX);
        segment.HasOne<Recording>().WithMany().HasForeignKey(s => s.RecordingId).OnDelete(DeleteBehavior.Restrict);
        segment.HasOne<Speaker>().WithMany().HasForeignKey(s => s.MachineSpeakerId).OnDelete(DeleteBehavior.Restrict);
        segment.HasOne<Speaker>().WithMany().HasForeignKey(s => s.HandSpeakerId).OnDelete(DeleteBehavior.Restrict);
    }
}
