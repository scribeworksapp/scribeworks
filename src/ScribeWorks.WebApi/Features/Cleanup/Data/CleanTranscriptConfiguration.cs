using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Cleanup.Data;

// The CleanTranscripts table, keyed by recording. Recordings are soft-deleted, so the key is Restrict. The (State, QueuedAt)
// index serves the worker's "oldest queued first".
public sealed class CleanTranscriptConfiguration : IEntityTypeConfiguration<CleanTranscript>
{
    public void Configure(EntityTypeBuilder<CleanTranscript> transcript)
    {
        transcript.HasKey(t => t.RecordingId);
        transcript.HasOne<Recording>().WithOne().HasForeignKey<CleanTranscript>(t => t.RecordingId).OnDelete(DeleteBehavior.Restrict);
        transcript.HasIndex(t => new { t.State, t.QueuedAt });
        transcript.HasIndex(t => t.TriggerTermId);
        transcript.Property(t => t.State).HasConversion<string>();
        transcript.Property(t => t.Mode).HasConversion<string>();
        transcript.Property(t => t.RequestedMode).HasConversion<string>();
        transcript.Property(t => t.Reason).HasConversion<string>();
        transcript.Property(t => t.FailureKind).HasConversion<string>();
        transcript.Property(t => t.FailedParts).AsJson("FailedPartsJson");
    }
}
