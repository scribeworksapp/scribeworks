using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Ai.Data;

// The LlmCalls table. A record, so no foreign keys. Indexed by time for Usage and by recording for a recording's AI card.
public sealed class LlmCallConfiguration : IEntityTypeConfiguration<LlmCall>
{
    public void Configure(EntityTypeBuilder<LlmCall> call)
    {
        call.ToTable("LlmCalls");
        call.HasKey(c => c.Id);
        call.Property(c => c.Id).ValueGeneratedNever();
        call.HasIndex(c => c.At);
        call.HasIndex(c => new { c.RecordingId, c.RunId });
        call.Property(c => c.Task).HasConversion<string>();
        call.Property(c => c.Kind).HasConversion<string>();
        call.Property(c => c.Where).HasConversion<string>();
        call.Property(c => c.CostSource).HasConversion<string>();
        call.Property(c => c.CostUsd).HasPrecision(18, 8);
    }
}
