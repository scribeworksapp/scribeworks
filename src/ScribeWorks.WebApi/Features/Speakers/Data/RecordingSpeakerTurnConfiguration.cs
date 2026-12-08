using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Speakers.Data;

// The RecordingSpeakerTurns table. Recordings are soft-deleted, so the key is Restrict.
public sealed class RecordingSpeakerTurnConfiguration : IEntityTypeConfiguration<RecordingSpeakerTurn>
{
    public void Configure(EntityTypeBuilder<RecordingSpeakerTurn> turn)
    {
        turn.HasKey(t => new { t.RecordingId, t.Index });
        turn.HasOne<Recording>().WithMany().HasForeignKey(t => t.RecordingId).OnDelete(DeleteBehavior.Restrict);
    }
}
