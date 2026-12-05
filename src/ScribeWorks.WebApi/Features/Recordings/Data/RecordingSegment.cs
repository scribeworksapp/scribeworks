namespace ScribeWorks.WebApi.Features.Recordings.Data;

public class RecordingSegment
{
    public Guid RecordingId { get; set; }

    public int Index { get; set; }

    public long StartMs { get; set; }

    public long EndMs { get; set; }

    public required string Text { get; set; }
}
