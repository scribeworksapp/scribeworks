namespace ScribeWorks.WebApi.Features.Tags.Data;

// A tag on a recording. Taking it off sets RemovedAt and RemovedBy; no row is ever deleted. A recording has a tag when there
// is a row with RemovedAt null whose tag has DeletedAt null.
public class RecordingTag
{
    public Guid Id { get; set; }

    public Guid RecordingId { get; set; }

    public Guid TagId { get; set; }

    public DateTimeOffset AddedAt { get; set; }

    public TagActor AddedBy { get; set; }

    public DateTimeOffset? RemovedAt { get; set; }

    public TagActor? RemovedBy { get; set; }
}
