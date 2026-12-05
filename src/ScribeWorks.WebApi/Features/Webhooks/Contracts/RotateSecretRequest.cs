using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>Body of POST /api/webhooks/{id}/secret (H3).</summary>
public record RotateSecretRequest(
    [property: JsonRequired] bool KeepOld);
