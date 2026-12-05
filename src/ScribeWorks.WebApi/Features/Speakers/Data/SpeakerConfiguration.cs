using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Speakers.Data;

// The Speakers table. Recordings and speakers are soft-deleted, so every key is Restrict. SQLite ignores a column's length,
// so the name limit is a check.
public sealed class SpeakerConfiguration : IEntityTypeConfiguration<Speaker>
{
    public void Configure(EntityTypeBuilder<Speaker> speaker)
    {
        speaker.HasOne<Recording>().WithMany().HasForeignKey(s => s.RecordingId).OnDelete(DeleteBehavior.Restrict);
        speaker.HasOne<Speaker>().WithMany().HasForeignKey(s => s.MergedIntoId).OnDelete(DeleteBehavior.Restrict);
        speaker.HasIndex(s => new { s.RecordingId, s.Number }).IsUnique();
        speaker.Property(s => s.Name).HasMaxLength(Speaker.NAME_MAX);
        speaker.ToTable(table => table.HasCheckConstraint("CK_Speakers_Name_Length", $"length(\"Name\") <= {Speaker.NAME_MAX}"));
    }
}
