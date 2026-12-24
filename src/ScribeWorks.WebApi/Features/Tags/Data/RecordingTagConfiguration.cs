using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Tags.Data;

// The RecordingTags table. Taking a tag off sets RemovedAt; nothing deletes a row, so both keys are Restrict. A recording has
// a tag once at a time: the unique index covers rows that are still on.
public sealed class RecordingTagConfiguration : IEntityTypeConfiguration<RecordingTag>
{
    public void Configure(EntityTypeBuilder<RecordingTag> row)
    {
        row.ToTable("RecordingTags");
        row.HasKey(r => r.Id);
        row.Property(r => r.Id).ValueGeneratedNever();
        row.HasOne<Recording>().WithMany().HasForeignKey(r => r.RecordingId).OnDelete(DeleteBehavior.Restrict);
        row.HasOne<Tag>().WithMany().HasForeignKey(r => r.TagId).OnDelete(DeleteBehavior.Restrict);
        row.HasIndex(r => new { r.RecordingId, r.TagId }).IsUnique().HasFilter("\"RemovedAt\" IS NULL");
        row.HasIndex(r => r.TagId);
        row.Property(r => r.AddedBy).HasConversion<string>().HasMaxLength(10);
        row.Property(r => r.RemovedBy).HasConversion<string>().HasMaxLength(10);
    }
}
