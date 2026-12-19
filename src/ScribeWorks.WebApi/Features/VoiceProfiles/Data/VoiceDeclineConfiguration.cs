using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Data;

// The VoiceDeclines table: one row per person and recording. Recordings and people are soft-deleted, so every key is Restrict.
public sealed class VoiceDeclineConfiguration : IEntityTypeConfiguration<VoiceDecline>
{
    public void Configure(EntityTypeBuilder<VoiceDecline> decline)
    {
        decline.HasOne<Recording>().WithMany().HasForeignKey(d => d.RecordingId).OnDelete(DeleteBehavior.Restrict);
        decline.HasOne<User>().WithMany().HasForeignKey(d => d.UserId).OnDelete(DeleteBehavior.Restrict);
        decline.HasIndex(d => new { d.RecordingId, d.UserId }).IsUnique();
    }
}
