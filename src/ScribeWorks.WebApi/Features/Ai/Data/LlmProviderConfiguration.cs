using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Ai.Data;

// The LlmProviders table. Removing a provider sets DeletedAt; nothing deletes a row.
public sealed class LlmProviderConfiguration : IEntityTypeConfiguration<LlmProvider>
{
    public void Configure(EntityTypeBuilder<LlmProvider> provider)
    {
        provider.ToTable("LlmProviders");
        provider.HasKey(p => p.Id);
        provider.Property(p => p.Id).ValueGeneratedNever();
        provider.Property(p => p.Name).HasMaxLength(100);
        provider.Property(p => p.Kind).HasConversion<string>();
        provider.Property(p => p.Where).HasConversion<string>();
        provider.Property(p => p.Status).HasConversion<string>();
    }
}
