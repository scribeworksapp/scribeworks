namespace ScribeWorks.WebApi.Features.Summaries.Data;

// The notes the model wrote for one part of a long transcript, saved as each part finishes so a retry resumes at the first
// part without notes. The segment range pins which transcript text the part covered. Deleted when the job completes.
public class SummaryPart
{
    public Guid RecordingId { get; set; }

    public int Index { get; set; }

    public int FirstSegmentIndex { get; set; }

    public int LastSegmentIndex { get; set; }

    public required string Notes { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
