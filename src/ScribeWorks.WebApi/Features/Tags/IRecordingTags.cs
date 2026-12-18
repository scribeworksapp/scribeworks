namespace ScribeWorks.WebApi.Features.Tags;

// Where every reader gets a recording's tags: a row with RemovedAt null whose tag has DeletedAt null.
public interface IRecordingTags
{
    // Every id asked for is in the result; tags are sorted by name. Doesn't check who is asking.
    Task<IReadOnlyDictionary<Guid, IReadOnlyList<TagView>>> ForAsync(IReadOnlyCollection<Guid> recordingIds, CancellationToken ct = default);

    // The person's live tags that have a description, sorted by name: what the model is offered.
    Task<IReadOnlyList<TagOption>> OfferedAsync(Guid userId, CancellationToken ct = default);
}
