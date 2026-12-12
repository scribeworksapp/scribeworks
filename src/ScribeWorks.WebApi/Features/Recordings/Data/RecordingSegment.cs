namespace ScribeWorks.WebApi.Features.Recordings.Data;

public class RecordingSegment
{
    public Guid RecordingId { get; set; }

    public int Index { get; set; }

    public long StartMs { get; set; }

    public long EndMs { get; set; }

    public required string Text { get; set; }

    public const int LANGUAGE_MAX = 8;

    // The language the phone heard on this line, in lower case; null when it did not say.
    public string? Language { get; set; }

    public Guid? MachineSpeakerId { get; set; }

    public Guid? HandSpeakerId { get; set; }
}
