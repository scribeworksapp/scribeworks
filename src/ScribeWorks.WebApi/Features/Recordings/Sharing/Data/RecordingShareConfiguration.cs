using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Recordings.Sharing.Data;

// The RecordingShares table. Nothing is hard deleted, so both keys are Restrict (no cascade from Recording).
public sealed class RecordingShareConfiguration : IEntityTypeConfiguration<RecordingShare>
{
    public void Configure(EntityTypeBuilder<RecordingShare> share)
    {
        share.HasOne<Recording>().WithMany().HasForeignKey(s => s.RecordingId).OnDelete(DeleteBehavior.Restrict);
        share.HasOne<User>().WithMany().HasForeignKey(s => s.UserId).OnDelete(DeleteBehavior.Restrict);
        share.HasIndex(s => new { s.RecordingId, s.UserId }).IsUnique();
        share.Property(s => s.Via).HasConversion<string>();
    }
}
