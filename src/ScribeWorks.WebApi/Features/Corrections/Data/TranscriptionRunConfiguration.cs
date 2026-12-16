using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Corrections.Data;

// The TranscriptionRuns table. Source is stored by name; runs go with their recording.
public sealed class TranscriptionRunConfiguration : IEntityTypeConfiguration<TranscriptionRun>
{
    public void Configure(EntityTypeBuilder<TranscriptionRun> run)
    {
        run.HasOne<Recording>().WithMany().HasForeignKey(r => r.RecordingId).OnDelete(DeleteBehavior.Cascade);
        run.HasIndex(r => new { r.RecordingId, r.CreatedAt });
        run.Property(r => r.Source).HasConversion<string>().HasMaxLength(20);
        run.Property(r => r.ModelFileVersion).HasMaxLength(TranscriptionRun.DETAIL_MAX);
        run.Property(r => r.AppVersion).HasMaxLength(TranscriptionRun.DETAIL_MAX);
        run.Property(r => r.OsVersion).HasMaxLength(TranscriptionRun.DETAIL_MAX);
    }
}
