namespace ScribeWorks.WebApi.Features.Vocabulary.Contracts;

// POST /api/vocabulary (C-V2). List is "mine" or "server" (admins only). Source is "typed", "transcript" or "csv".
// Fields are nullable so VocabularyGuards, not the model binder, answers a missing one with a field error.
public sealed record AddTermRequest(
    string? List,
    string? WriteAs,
    IReadOnlyList<string>? HeardAs,
    string? Note,
    string? Source,
    Guid? FromRecordingId,
    IReadOnlyList<Guid>? CleanUpRecordingIds);
