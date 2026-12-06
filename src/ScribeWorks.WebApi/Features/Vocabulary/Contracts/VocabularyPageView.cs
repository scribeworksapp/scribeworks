namespace ScribeWorks.WebApi.Features.Vocabulary.Contracts;

// GET /api/vocabulary (C-V1). List is "mine" or "server". MoreLabel reads "Showing 25 of 41" and is always set.
public sealed record VocabularyPageView(
    string List,
    bool CanEditServer,
    VocabularyCountsView Counts,
    IReadOnlyList<TermRowView> Rows,
    int Total,
    string MoreLabel);
