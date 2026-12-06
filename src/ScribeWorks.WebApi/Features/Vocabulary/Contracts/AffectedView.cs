namespace ScribeWorks.WebApi.Features.Vocabulary.Contracts;

// GET /api/vocabulary/affected (C-V3), and the affected part of an import result.
public sealed record AffectedView(int Count, IReadOnlyList<Guid> RecordingIds, string Label);
