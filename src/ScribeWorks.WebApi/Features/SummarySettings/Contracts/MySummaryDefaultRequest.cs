using System.ComponentModel.DataAnnotations;

namespace ScribeWorks.WebApi.Features.SummarySettings.Contracts;

// PUT /api/settings/summaries/mine: the person's own default. templateId is required when mode is fixed.
public sealed record MySummaryDefaultRequest([param: Required] string Mode, Guid? TemplateId);
