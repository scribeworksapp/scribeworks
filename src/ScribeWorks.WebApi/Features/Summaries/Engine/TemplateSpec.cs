namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// A template as the engine and Detect see it. Version is the template's own version at the moment of the call.
public sealed record TemplateSpec(
    Guid Id,
    string Name,
    int Version,
    string WhenToUse,
    string Instructions,
    bool InDetect,
    IReadOnlyList<TemplateSection> Sections);
