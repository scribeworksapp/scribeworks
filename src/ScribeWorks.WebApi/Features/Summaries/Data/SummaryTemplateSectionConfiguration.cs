using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Summaries.Data;

// The SummaryTemplateSections table, keyed by (TemplateId, Position).
public sealed class SummaryTemplateSectionConfiguration : IEntityTypeConfiguration<SummaryTemplateSection>
{
    public void Configure(EntityTypeBuilder<SummaryTemplateSection> section)
    {
        section.HasKey(s => new { s.TemplateId, s.Position });
        section.HasOne<SummaryTemplate>().WithMany().HasForeignKey(s => s.TemplateId).OnDelete(DeleteBehavior.Cascade);
    }
}
