using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;

// POST /api/summary-templates and PUT /api/summary-templates/{id} (C4). A 400 names the field it is about, such as name, whenToUse or sections.
public sealed record SaveTemplateRequest(
    [param: Required, StringLength(80, MinimumLength = 1)] string Name,
    [param: Required] string Scope,
    [param: Required, StringLength(500)] string WhenToUse,
    [property: JsonRequired] bool InDetect,
    [param: Required] IReadOnlyList<TemplateSection> Sections,
    [param: Required, StringLength(4000)] string Instructions);
