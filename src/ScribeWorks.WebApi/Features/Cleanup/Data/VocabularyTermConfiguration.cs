using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Accounts;

namespace ScribeWorks.WebApi.Features.Cleanup.Data;

// The VocabularyTerms table. A term goes with its owner; the server list (OwnerUserId null) has no owner row. Forms and
// applications go with their term.
public sealed class VocabularyTermConfiguration : IEntityTypeConfiguration<VocabularyTerm>
{
    public void Configure(EntityTypeBuilder<VocabularyTerm> term)
    {
        term.HasKey(t => t.Id);
        term.HasIndex(t => t.OwnerUserId);
        term.HasOne<User>().WithMany().HasForeignKey(t => t.OwnerUserId).OnDelete(DeleteBehavior.Cascade);
        term.Property(t => t.Source).HasConversion<string>();
    }
}
