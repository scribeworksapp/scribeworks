using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Cleanup.Data;

// The VocabularyHeardAs table, keyed by (TermId, Text).
public sealed class VocabularyHeardAsConfiguration : IEntityTypeConfiguration<VocabularyHeardAs>
{
    public void Configure(EntityTypeBuilder<VocabularyHeardAs> form)
    {
        form.HasKey(f => new { f.TermId, f.Text });
        form.HasIndex(f => f.Text);
        form.HasOne<VocabularyTerm>().WithMany().HasForeignKey(f => f.TermId).OnDelete(DeleteBehavior.Cascade);
    }
}
