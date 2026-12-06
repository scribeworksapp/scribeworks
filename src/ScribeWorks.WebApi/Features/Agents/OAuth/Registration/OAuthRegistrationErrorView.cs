using System.Text.Json.Serialization;

namespace ScribeWorks.WebApi.Features.Agents.OAuth.Registration;

public sealed record OAuthRegistrationErrorView(
    [property: JsonPropertyName("error")] string Error,
    [property: JsonPropertyName("error_description")] string ErrorDescription);
