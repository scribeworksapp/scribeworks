using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>Body of POST /api/webhooks and PATCH /api/webhooks/{id} (H3). Scope is "user" or "server" and is ignored on PATCH. S0-api checks it and answers with the sentences H3 lists.</summary>
public record WebhookInputRequest(
    string Name,
    string Url,
    string Scope,
    IReadOnlyList<string> Events,
    [property: JsonRequired] bool IncludeText,
    [property: JsonRequired] bool Active);
