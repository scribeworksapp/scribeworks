using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Accounts;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Data;

// The VoiceEnrolmentChunks table: at most one part per person, consent and step.
public sealed class VoiceEnrolmentChunkConfiguration : IEntityTypeConfiguration<VoiceEnrolmentChunk>
{
    public void Configure(EntityTypeBuilder<VoiceEnrolmentChunk> chunk)
    {
        chunk.HasOne<User>().WithMany().HasForeignKey(c => c.UserId).OnDelete(DeleteBehavior.Restrict);
        chunk.HasIndex(c => new { c.UserId, c.ConsentId, c.Step }).IsUnique();
        chunk.ToTable(table => table.HasCheckConstraint("CK_VoiceEnrolmentChunks_Step", "\"Step\" BETWEEN 1 AND 3"));
    }
}
