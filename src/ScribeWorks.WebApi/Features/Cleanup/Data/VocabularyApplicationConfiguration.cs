using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Cleanup.Data;

// The VocabularyApplications table, keyed by (TermId, RecordingId).
public sealed class VocabularyApplicationConfiguration : IEntityTypeConfiguration<VocabularyApplication>
{
    public void Configure(EntityTypeBuilder<VocabularyApplication> application)
    {
        application.HasKey(a => new { a.TermId, a.RecordingId });
        application.HasIndex(a => a.RecordingId);
        application.HasOne<VocabularyTerm>().WithMany().HasForeignKey(a => a.TermId).OnDelete(DeleteBehavior.Cascade);
        application.HasOne<Recording>().WithMany().HasForeignKey(a => a.RecordingId).OnDelete(DeleteBehavior.Cascade);
    }
}
