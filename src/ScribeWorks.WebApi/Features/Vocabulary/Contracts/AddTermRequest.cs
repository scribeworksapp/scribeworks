using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Vocabulary.Contracts;

// POST /api/vocabulary (C-V2). List is "mine" or "server" (admins only). Source is "typed", "transcript" or "csv".
// Fields are nullable so VocabularyGuards, not the model binder, answers a missing one with a field error.
public sealed record AddTermRequest(
    [param: PhoneValues("mine", "server")] string? List,
    string? WriteAs,
    IReadOnlyList<string>? HeardAs,
    string? Note,
    [param: PhoneValues("typed", "transcript", "csv")] string? Source,
    Guid? FromRecordingId,
    IReadOnlyList<Guid>? CleanUpRecordingIds);
