namespace ScribeWorks.WebApi.Features.Cleanup.Data;

// How often a term was applied in a recording's last clean-up run. The runner replaces a recording's rows each run.
public class VocabularyApplication
{
    public Guid TermId { get; set; }

    public Guid RecordingId { get; set; }

    public int Count { get; set; }

    public DateTimeOffset LastAppliedAt { get; set; }
}
