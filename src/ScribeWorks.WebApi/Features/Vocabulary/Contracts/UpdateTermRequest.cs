namespace ScribeWorks.WebApi.Features.Vocabulary.Contracts;

// PUT /api/vocabulary/{id} (C-V2).
public sealed record UpdateTermRequest(string? WriteAs, IReadOnlyList<string>? HeardAs, string? Note);
