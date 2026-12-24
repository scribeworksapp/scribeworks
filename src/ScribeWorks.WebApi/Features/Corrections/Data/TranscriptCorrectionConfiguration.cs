using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Corrections.Data;

// The TranscriptCorrections table. Kind, State and CleanupMode are stored by name. People are never deleted, so the user key
// is Restrict; rows go with their recording, and with their run (both cascade from the recording, so a recording can be deleted).
public sealed class TranscriptCorrectionConfiguration : IEntityTypeConfiguration<TranscriptCorrection>
{
    public void Configure(EntityTypeBuilder<TranscriptCorrection> correction)
    {
        correction.HasOne<Recording>().WithMany().HasForeignKey(c => c.RecordingId).OnDelete(DeleteBehavior.Cascade);
        correction.HasOne<User>().WithMany().HasForeignKey(c => c.UserId).OnDelete(DeleteBehavior.Restrict);
        correction.HasOne<TranscriptionRun>().WithMany().HasForeignKey(c => c.TranscriptionRunId).OnDelete(DeleteBehavior.Cascade);
        correction.HasIndex(c => new { c.RecordingId, c.SegmentIndex, c.At });
        correction.HasIndex(c => c.At);
        correction.Property(c => c.Kind).HasConversion<string>().HasMaxLength(20);
        correction.Property(c => c.State).HasConversion<string>().HasMaxLength(20);
        correction.Property(c => c.CleanupMode).HasConversion<string>().HasMaxLength(20);
        correction.Property(c => c.Language).HasMaxLength(RecordingSegment.LANGUAGE_MAX);
    }
}
