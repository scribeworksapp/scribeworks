namespace ScribeWorks.WebApi.Features.Vocabulary.Contracts;

// POST /api/vocabulary/reclean (C-V4).
public sealed record RecleanRequest(IReadOnlyList<Guid>? RecordingIds);
