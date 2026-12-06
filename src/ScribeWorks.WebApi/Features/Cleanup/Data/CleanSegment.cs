namespace ScribeWorks.WebApi.Features.Cleanup.Data;

// The clean text of one raw segment, keyed by the raw segment's index so its times stay the raw ones. Written only by the
// clean-up runner; nobody edits it by hand.
public class CleanSegment
{
    public Guid RecordingId { get; set; }

    public int Index { get; set; }

    public required string Text { get; set; }

    public bool ParagraphStart { get; set; }

    // The model's text was thrown away and Text is the raw text (with the vocabulary applied).
    public bool KeptRaw { get; set; }

    // Stored as the JSON column FixesJson: a JSON value, not an entity.
    public IReadOnlyList<CleanSegmentFix> Fixes { get; set; } = [];
}
