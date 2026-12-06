namespace ScribeWorks.WebApi.Features.Agents.OAuth.Stores;

// What a client sends to dynamic client registration, once the endpoint has checked it.
public sealed record ClientRegistration(string ClientName, string? ClientUri, IReadOnlyList<string> RedirectUris);
