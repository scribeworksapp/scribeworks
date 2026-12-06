namespace ScribeWorks.WebApi.Features.Agents.OAuth.Stores;

// What a redeemed authorization code grants: the client acts for the person through this connection, with this scope.
public sealed record CodeGrant(string ClientId, Guid UserId, Guid ConnectionId, string Scope, string Resource);
