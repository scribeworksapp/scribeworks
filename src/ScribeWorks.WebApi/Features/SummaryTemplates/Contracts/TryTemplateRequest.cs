using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.SummaryTemplates.Contracts;

// POST /api/summary-templates/try (C4, W15 Try it): runs the template as it stands in the editor on one recording. Nothing is saved.
public sealed record TryTemplateRequest([param: Required] SaveTemplateRequest Template, [property: JsonRequired] Guid RecordingId);
