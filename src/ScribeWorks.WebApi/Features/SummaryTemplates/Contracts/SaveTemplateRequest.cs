using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;

// POST /api/summary-templates and PUT /api/summary-templates/{id} (C4). A 400 names the field it is about, such as name, whenToUse or sections.
// The rules (name 1-60 characters, 1-12 unique sections, instructions up to 4,000 characters) are checked by the service, not by
// model binding, so every refusal comes back as an ErrorResponse that names its field.
public sealed record SaveTemplateRequest(
    string Name,
    string Scope,
    string WhenToUse,
    [property: JsonRequired] bool InDetect,
    IReadOnlyList<TemplateSection> Sections,
    string Instructions);
