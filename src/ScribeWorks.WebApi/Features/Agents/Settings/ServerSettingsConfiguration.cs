using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Agents.Settings;

// The ServerSettings table: one row, seeded on, never added or deleted.
public sealed class ServerSettingsConfiguration : IEntityTypeConfiguration<ServerSettings>
{
    public void Configure(EntityTypeBuilder<ServerSettings> settings)
    {
        settings.Property(s => s.Id).ValueGeneratedNever();
        // The existing row takes the column defaults: voice profiles off, 12 months, no policy page. SQLite ignores a column's
        // length, so the policy address limit is a check there.
        settings.Property(s => s.VoiceProfilesEnabled).HasDefaultValue(false);
        settings.Property(s => s.VoiceUnusedMonths).HasDefaultValue(ServerSettings.VOICE_UNUSED_MONTHS_DEFAULT).HasSentinel(ServerSettings.VOICE_UNUSED_MONTHS_DEFAULT);
        settings.Property(s => s.VoicePolicyUrl).HasMaxLength(ServerSettings.VOICE_POLICY_URL_MAX);
        // The existing row takes the column default: on. The sentinel is the default itself, so an admin's off is written as off.
        settings.Property(s => s.ImproveTranscriptionEnabled).HasDefaultValue(true).HasSentinel(true);
        settings.Property(s => s.ServerTranscriptionEnabled).HasDefaultValue(false);
        settings.Property(s => s.CloudSpeechAllowed).HasDefaultValue(false);
        // On for the existing row too, with the same sentinel as above.
        settings.Property(s => s.FindingsEnabled).HasDefaultValue(true).HasSentinel(true);
        settings.Property(s => s.FindingsNoticeSeen).HasDefaultValue(false);
        settings.Property(s => s.SharedMatchingEnabled).HasDefaultValue(false);
        settings.Property(s => s.SharedMatchingPlaces).HasMaxLength(ServerSettings.SHARED_PLACES_MAX);
        settings.Property(s => s.SignUpMode).HasMaxLength(20);
        settings.Property(s => s.AllowedDomains).HasMaxLength(ServerSettings.ALLOWED_DOMAINS_MAX);
        settings.ToTable(table =>
        {
            table.HasCheckConstraint("CK_ServerSettings_VoicePolicyUrl_Length", $"length(\"VoicePolicyUrl\") <= {ServerSettings.VOICE_POLICY_URL_MAX}");
            table.HasCheckConstraint("CK_ServerSettings_SharedMatchingPlaces_Length", $"length(\"SharedMatchingPlaces\") <= {ServerSettings.SHARED_PLACES_MAX}");
            table.HasCheckConstraint("CK_ServerSettings_VoiceUnusedMonths", "\"VoiceUnusedMonths\" BETWEEN 1 AND 24");
        });
        settings.HasData(new ServerSettings
        {
            Id = ServerSettings.ROW_ID,
            AgentsEnabled = true,
            VoiceProfilesEnabled = false,
            VoiceUnusedMonths = ServerSettings.VOICE_UNUSED_MONTHS_DEFAULT,
            ImproveTranscriptionEnabled = true,
            ServerTranscriptionEnabled = false,
            CloudSpeechAllowed = false,
            SharedMatchingEnabled = false,
            FindingsEnabled = true,
            FindingsNoticeSeen = false,
        });
    }
}
