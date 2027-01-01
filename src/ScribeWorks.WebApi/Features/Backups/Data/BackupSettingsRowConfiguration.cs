using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Backups.Data;

public sealed class BackupSettingsRowConfiguration : IEntityTypeConfiguration<BackupSettingsRow>
{
    public void Configure(EntityTypeBuilder<BackupSettingsRow> settings)
    {
        settings.ToTable("BackupSettings", table => table.HasCheckConstraint("CK_BackupSettings_OneRow", "\"Id\" = 1"));
        settings.HasKey(s => s.Id);
        settings.Property(s => s.Id).ValueGeneratedNever();
    }
}
