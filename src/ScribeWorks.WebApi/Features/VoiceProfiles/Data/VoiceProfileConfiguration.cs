using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Accounts;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Data;

// The VoiceProfiles table: one per person. SQLite ignores a column's length, so the limits are checks.
public sealed class VoiceProfileConfiguration : IEntityTypeConfiguration<VoiceProfile>
{
    public void Configure(EntityTypeBuilder<VoiceProfile> profile)
    {
        profile.HasOne<User>().WithMany().HasForeignKey(p => p.UserId).OnDelete(DeleteBehavior.Restrict);
        profile.HasIndex(p => p.UserId).IsUnique();
        profile.Property(p => p.ModelSha).HasMaxLength(VoiceProfile.MODEL_SHA_LENGTH);
        profile.Property(p => p.ConsentVersion).HasMaxLength(VoiceEvent.CONSENT_VERSION_MAX);
        profile.ToTable(table => table.HasCheckConstraint("CK_VoiceProfiles_ModelSha_Length", $"length(\"ModelSha\") <= {VoiceProfile.MODEL_SHA_LENGTH}"));
    }
}
