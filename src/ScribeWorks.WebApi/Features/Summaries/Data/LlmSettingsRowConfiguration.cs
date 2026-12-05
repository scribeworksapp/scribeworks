using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Summaries.Data;

// The LlmSettings table: one row, Id = 1 (a check keeps it that way). The id is never generated. Deleting the default
// template clears the default back to "none chosen".
public sealed class LlmSettingsRowConfiguration : IEntityTypeConfiguration<LlmSettingsRow>
{
    public void Configure(EntityTypeBuilder<LlmSettingsRow> settings)
    {
        settings.ToTable("LlmSettings", table => table.HasCheckConstraint("CK_LlmSettings_Single", $"\"Id\" = {LlmSettingsRow.SINGLE_ID}"));
        settings.Property(s => s.Id).ValueGeneratedNever();
        settings.Property(s => s.DefaultMode).HasConversion<string>();
        settings.HasOne<SummaryTemplate>().WithMany().HasForeignKey(s => s.DefaultTemplateId).OnDelete(DeleteBehavior.SetNull);
    }
}
