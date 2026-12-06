using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Agents.OAuth.Registration;

// The RFC 7591 fields ScribeWorks reads. Any other metadata a client sends is ignored.
public sealed record ClientRegistrationRequest(
    [property: JsonPropertyName("client_name")] string? ClientName,
    [property: JsonPropertyName("redirect_uris")] IReadOnlyList<string>? RedirectUris,
    [property: JsonPropertyName("client_uri")] string? ClientUri = null);
