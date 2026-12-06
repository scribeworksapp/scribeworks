using ScribeWorks.WebApi.Features.Summaries.Engine;

namespace ScribeWorks.WebApi.Features.Summaries.Templates;

// A built-in as written in code. Key is stable forever (it is the database's handle on it); ContentVersion goes up whenever
// the text below changes, so an upgrade can refresh an unchanged row and only flag a changed one (D18).
public sealed record BuiltInTemplate(
    string Key,
    string Name,
    int ContentVersion,
    string WhenToUse,
    bool InDetect,
    string Instructions,
    IReadOnlyList<TemplateSection> Sections);
