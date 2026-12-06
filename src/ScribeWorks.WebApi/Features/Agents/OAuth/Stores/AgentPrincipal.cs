namespace ScribeWorks.WebApi.Features.Agents.OAuth.Stores;

// Who a valid access token acts for: the person, the connection the token belongs to, the client's name and the scope.
public sealed record AgentPrincipal(Guid UserId, Guid ConnectionId, string ClientName, string Scope);
