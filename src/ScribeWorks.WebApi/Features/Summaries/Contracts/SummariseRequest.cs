using System.Text.Json.Serialization;
using ScribeWorks.WebApi.Features.Ai.Contracts;

namespace ScribeWorks.WebApi.Features.Summaries.Contracts;

/// <summary>
/// POST /api/recordings/{id}/summary (C2). The body is optional. TemplateId is a template to use, a Detect choice or a pick from the template menu; without it the person's default applies.
/// Model is a Regenerate pick (L5): without it the task's own model runs. A non-admin may only pick a model the server already uses (400 model_not_allowed).
/// </summary>
public record SummariseRequest(Guid? TemplateId, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ModelRefView? Model = null);
