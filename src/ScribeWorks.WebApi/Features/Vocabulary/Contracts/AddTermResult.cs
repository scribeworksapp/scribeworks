namespace ScribeWorks.WebApi.Features.Vocabulary.Contracts;

public sealed record AddTermResult(TermRowView Term, int CleaningCount, string ToastLabel);
