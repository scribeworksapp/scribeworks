using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Transcription.Data;

namespace ScribeWorks.WebApi.Features.Recordings.Data;

// The Recordings table. People are never deleted, so the user key is Restrict. SQLite ignores a column's length, so
// the title and external id limits are checks.
public sealed class RecordingConfiguration : IEntityTypeConfiguration<Recording>
{
    public void Configure(EntityTypeBuilder<Recording> recording)
    {
        recording.HasOne<User>().WithMany().HasForeignKey(r => r.UserId).OnDelete(DeleteBehavior.Restrict);
        recording.HasIndex(r => new { r.UserId, r.SourceKind, r.ExternalId }).IsUnique();
        recording.Property(r => r.SourceKind).HasConversion<string>();
        recording.Property(r => r.LinkScope).HasConversion<string>().HasDefaultValue(LinkScope.People);
        recording.Property(r => r.SpeakersState).HasConversion<string>().HasDefaultValue(SpeakersState.None);
        recording.Property(r => r.SpeakersSource).HasConversion<string>().HasDefaultValue(SpeakersSource.None);
        recording.Property(r => r.TranscribeState).HasConversion<string>().HasDefaultValue(TranscribeState.None);
        recording.Property(r => r.TranscribeClaimedBy).HasMaxLength(100);
        recording.Property(r => r.StartedFrom).HasConversion<string>().HasDefaultValue(RecordingStartedFrom.App);
        recording.Property(r => r.Title).HasMaxLength(Recording.TITLE_MAX);
        recording.Property(r => r.ExternalId).HasMaxLength(Recording.EXTERNAL_ID_MAX);
        recording.Property(r => r.BookmarksMs).AsJson("BookmarksMs").HasDefaultValue(new List<long>());
        recording.Property(r => r.Languages!).AsJson("Languages");
        recording.ToTable(table =>
        {
            table.HasCheckConstraint("CK_Recordings_Title_Length", $"length(\"Title\") <= {Recording.TITLE_MAX}");
            table.HasCheckConstraint("CK_Recordings_ExternalId_Length", $"length(\"ExternalId\") <= {Recording.EXTERNAL_ID_MAX}");
        });
    }
}
