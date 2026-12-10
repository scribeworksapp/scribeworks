using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Data;

// The PhoneVoiceCopies table: one row per phone session, replaced by every download.
public sealed class PhoneVoiceCopyConfiguration : IEntityTypeConfiguration<PhoneVoiceCopy>
{
    public void Configure(EntityTypeBuilder<PhoneVoiceCopy> copy)
    {
        copy.HasKey(c => c.DeviceSessionId);
        copy.Property(c => c.DeviceSessionId).ValueGeneratedNever();
        copy.Property(c => c.HeldVersion).HasMaxLength(PhoneVoiceCopy.HELD_VERSION_MAX);
    }
}
