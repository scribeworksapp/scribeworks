using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Ai.Data;

// The LlmTaskSettings table, one row per task. The model and fallback are not foreign keys to LlmModels: a model that goes
// away leaves the setting in place and the task shows "Pick a model" (D18).
public sealed class LlmTaskSettingConfiguration : IEntityTypeConfiguration<LlmTaskSetting>
{
    public void Configure(EntityTypeBuilder<LlmTaskSetting> setting)
    {
        setting.ToTable("LlmTaskSettings");
        setting.HasKey(s => s.Task);
        setting.Property(s => s.Task).HasConversion<string>().ValueGeneratedNever();
        setting.HasOne<LlmProvider>().WithMany().HasForeignKey(s => s.ProviderId).OnDelete(DeleteBehavior.Restrict);
        setting.HasOne<LlmProvider>().WithMany().HasForeignKey(s => s.FallbackProviderId).OnDelete(DeleteBehavior.Restrict);
    }
}
