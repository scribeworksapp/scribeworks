using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Accounts;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Data;

// The VoiceEvents table. Kind is stored by name. SQLite ignores a column's length, so the Client limit is a check.
public sealed class VoiceEventConfiguration : IEntityTypeConfiguration<VoiceEvent>
{
    public void Configure(EntityTypeBuilder<VoiceEvent> voiceEvent)
    {
        voiceEvent.HasOne<User>().WithMany().HasForeignKey(e => e.UserId).OnDelete(DeleteBehavior.Restrict);
        voiceEvent.HasIndex(e => new { e.UserId, e.At });
        voiceEvent.Property(e => e.Kind).HasConversion<string>().HasMaxLength(40);
        voiceEvent.Property(e => e.Client).HasMaxLength(VoiceEvent.CLIENT_MAX);
        voiceEvent.Property(e => e.SignedName).HasMaxLength(VoiceEvent.SIGNED_NAME_MAX);
        voiceEvent.Property(e => e.Locale).HasMaxLength(VoiceEvent.LOCALE_MAX);
        voiceEvent.Property(e => e.ConsentVersion).HasMaxLength(VoiceEvent.CONSENT_VERSION_MAX);
        voiceEvent.Property(e => e.ConsentHash).HasMaxLength(VoiceEvent.CONSENT_HASH_LENGTH);
        voiceEvent.Property(e => e.PolicyUrl).HasMaxLength(VoiceEvent.POLICY_URL_MAX);
        voiceEvent.Property(e => e.SharedVersion).HasMaxLength(VoiceEvent.CONSENT_VERSION_MAX);
        voiceEvent.Property(e => e.SharedHash).HasMaxLength(VoiceEvent.CONSENT_HASH_LENGTH);
        voiceEvent.Property(e => e.Places).HasMaxLength(VoiceEvent.PLACES_MAX);
        voiceEvent.ToTable(table =>
        {
            table.HasCheckConstraint("CK_VoiceEvents_Client_Length", $"length(\"Client\") <= {VoiceEvent.CLIENT_MAX}");
            table.HasCheckConstraint("CK_VoiceEvents_SharedVersion_Length", $"length(\"SharedVersion\") <= {VoiceEvent.CONSENT_VERSION_MAX}");
            table.HasCheckConstraint("CK_VoiceEvents_SharedHash_Length", $"length(\"SharedHash\") <= {VoiceEvent.CONSENT_HASH_LENGTH}");
            table.HasCheckConstraint("CK_VoiceEvents_Places_Length", $"length(\"Places\") <= {VoiceEvent.PLACES_MAX}");
        });
    }
}
