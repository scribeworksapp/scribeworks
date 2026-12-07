using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.SummarySettings.Contracts;

// PUT /api/settings/summaries (admin): the auto switch and the default for new people. A 400 names its field. The model is set in Settings › AI.
public sealed record UpdateSummarySettingsRequest(
    [property: JsonRequired] bool AutoSummarise,
    [param: Required] string NewPeopleMode,
    Guid? NewPeopleTemplateId);
