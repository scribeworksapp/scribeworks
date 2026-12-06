namespace ScribeWorks.WebApi.Features.Speakers.Data;

// One person found in a recording. Soft delete only: a merge sets MergedIntoId, a removal sets RemovedAt, and the row stays so
// Number is never reused.
public class Speaker
{
    public const int NAME_MAX = 100;

    public Guid Id { get; set; }

    public Guid RecordingId { get; set; }

    // 1-based, unique per recording.
    public int Number { get; set; }

    public string? Name { get; set; }

    public Guid? MergedIntoId { get; set; }

    public DateTimeOffset? RemovedAt { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
