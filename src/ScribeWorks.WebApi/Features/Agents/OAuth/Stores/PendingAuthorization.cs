namespace ScribeWorks.WebApi.Features.Agents.OAuth.Stores;

// An authorize request that has passed its checks and waits for consent. State is the client's own value, handed back on
// the redirect unchanged. It belongs to nobody yet: authorize is anonymous, and whoever signs in on the consent page answers it.
public sealed record PendingAuthorization(
    string ClientId,
    string RedirectUri,
    string? State,
    string CodeChallenge,
    string Scope,
    string Resource);
