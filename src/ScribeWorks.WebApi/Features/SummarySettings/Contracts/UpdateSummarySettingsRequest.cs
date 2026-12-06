using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.SummarySettings.Contracts;

// PUT /api/settings/summaries (admin). apiKey null or empty keeps the saved key; a value replaces it. requestTimeoutSeconds null means the default. A field set by the environment is ignored. A 400 names its field.
public sealed record UpdateSummarySettingsRequest(
    [param: Required, StringLength(500)] string BaseUrl,
    [param: StringLength(500)] string? ApiKey,
    [param: Required, StringLength(200)] string Model,
    [param: Range(1024, 2_000_000)][property: JsonRequired] int ContextTokens,
    int? RequestTimeoutSeconds,
    [property: JsonRequired] bool AutoSummarise,
    [param: Required] string NewPeopleMode,
    Guid? NewPeopleTemplateId);
