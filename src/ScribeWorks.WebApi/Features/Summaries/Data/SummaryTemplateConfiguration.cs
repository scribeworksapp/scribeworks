using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Accounts;

namespace ScribeWorks.WebApi.Features.Summaries.Data;

// The SummaryTemplates table. People are never deleted, so the owner key is Restrict. A built-in key is unique when set.
// Sections go in their own table and are removed with their template.
public sealed class SummaryTemplateConfiguration : IEntityTypeConfiguration<SummaryTemplate>
{
    public void Configure(EntityTypeBuilder<SummaryTemplate> template)
    {
        template.HasOne<User>().WithMany().HasForeignKey(t => t.OwnerUserId).OnDelete(DeleteBehavior.Restrict);
        template.HasIndex(t => t.BuiltInKey).IsUnique().HasFilter("\"BuiltInKey\" IS NOT NULL");
        template.HasIndex(t => t.OwnerUserId);
        template.Property(t => t.Scope).HasConversion<string>();
        template.Property(t => t.Name).HasMaxLength(SummaryTemplate.NAME_MAX);
        template.Property(t => t.DuplicatedFromName).HasMaxLength(SummaryTemplate.NAME_MAX);
        template.ToTable(table => table.HasCheckConstraint("CK_SummaryTemplates_Name_Length", $"length(\"Name\") <= {SummaryTemplate.NAME_MAX}"));
    }
}
