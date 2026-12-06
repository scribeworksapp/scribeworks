using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.SummarySettings.Contracts;

// POST /api/settings/summaries/test (admin): tries the form as it stands. apiKey null tries the saved key; requestTimeoutSeconds null uses the saved limit.
public sealed record TestConnectionRequest(
    [param: Required, StringLength(500)] string BaseUrl,
    [param: StringLength(500)] string? ApiKey,
    [param: StringLength(200)] string? Model,
    [param: Range(1024, 2_000_000)][property: JsonRequired] int ContextTokens,
    int? RequestTimeoutSeconds = null);
