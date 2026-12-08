using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Ai.Data;

// The LlmModels table, keyed by (ProviderId, ModelId). Providers are soft-deleted, so the key is Restrict.
public sealed class LlmModelConfiguration : IEntityTypeConfiguration<LlmModel>
{
    public void Configure(EntityTypeBuilder<LlmModel> model)
    {
        model.ToTable("LlmModels");
        model.HasKey(m => new { m.ProviderId, m.ModelId });
        model.HasOne<LlmProvider>().WithMany().HasForeignKey(m => m.ProviderId).OnDelete(DeleteBehavior.Restrict);
        model.Property(m => m.PriceInPerMillion).HasPrecision(18, 6);
        model.Property(m => m.PriceOutPerMillion).HasPrecision(18, 6);
    }
}
