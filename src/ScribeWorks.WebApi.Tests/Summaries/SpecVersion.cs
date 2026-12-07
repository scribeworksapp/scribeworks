using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Tests.Summaries;

// One version to seed, numbered by its place in SummarySpec.Versions (1, 2, ...).
public sealed record SpecVersion(
    string Markdown,
    SummaryVersionKind Kind = SummaryVersionKind.Generated,
    string TemplateName = "Meeting",
    int TemplateVersion = 1,
    bool Detected = false,
    string? Model = "test-model",
    string? Host = "example.com",
    int Parts = 1,
    Guid? ByUserId = null,
    string? SuggestedTitle = null);
