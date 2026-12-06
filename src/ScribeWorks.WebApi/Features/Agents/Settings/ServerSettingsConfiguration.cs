using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Agents.Settings;

// The ServerSettings table: one row, seeded on, never added or deleted.
public sealed class ServerSettingsConfiguration : IEntityTypeConfiguration<ServerSettings>
{
    public void Configure(EntityTypeBuilder<ServerSettings> settings)
    {
        settings.Property(s => s.Id).ValueGeneratedNever();
        settings.HasData(new ServerSettings { Id = ServerSettings.ROW_ID, AgentsEnabled = true });
    }
}
