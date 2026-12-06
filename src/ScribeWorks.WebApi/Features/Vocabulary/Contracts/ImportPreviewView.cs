namespace ScribeWorks.WebApi.Features.Vocabulary.Contracts;

public sealed record ImportPreviewView(IReadOnlyList<ImportRowView> Rows, string SummaryLabel, int ImportCount);
