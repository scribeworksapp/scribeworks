namespace ScribeWorks.WebApi.Features.Vocabulary;

// Recordings whose raw text has a heard-as form. RecordingIds is every such recording, oldest upload first; CountsByForm is
// how many of them have each form (a form with none is left out).
public sealed record AffectedResult(int Count, IReadOnlyList<Guid> RecordingIds, IReadOnlyDictionary<string, int> CountsByForm);
