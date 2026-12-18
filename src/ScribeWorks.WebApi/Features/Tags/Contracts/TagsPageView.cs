namespace ScribeWorks.WebApi.Features.Tags.Contracts;

// GET /api/tags (C2). Rows are sorted by name, ignoring case. FullLabel is null until the person has 50 tags.
public sealed record TagsPageView(IReadOnlyList<TagRowView> Rows, string CountLabel, string? FullLabel);
