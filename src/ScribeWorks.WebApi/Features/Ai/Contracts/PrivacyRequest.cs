using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>PUT /api/settings/ai/privacy (L3): the server-wide "only use hosts that do not keep the text" switch.</summary>
public record PrivacyRequest([property: JsonRequired] bool DenyDataCollection);
