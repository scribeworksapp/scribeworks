using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.VoiceProfiles.Data;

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
        // Existing rows get None from the column; the sentinel is the default itself.
        speaker.Property(s => s.VoiceMatch).HasConversion<string>().HasMaxLength(20).HasDefaultValue(VoiceMatch.None).HasSentinel(VoiceMatch.None);
        speaker.HasOne<User>().WithMany().HasForeignKey(s => s.VoiceUserId).OnDelete(DeleteBehavior.Restrict);
        speaker.HasIndex(s => s.VoiceUserId);
        speaker.Property(s => s.VoiceModelSha).HasMaxLength(VoiceProfile.MODEL_SHA_LENGTH);
        speaker.ToTable(table => table.HasCheckConstraint("CK_Speakers_Name_Length", $"length(\"Name\") <= {Speaker.NAME_MAX}"));
    }
}
