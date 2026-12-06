namespace ScribeWorks.WebApi.Features.Agents.Connections;

// A connection as the services hand it out.
public sealed record AgentConnectionView(
    Guid Id,
    string ClientId,
    string ClientName,
    string ClientSite,
    string Scope,
    DateTimeOffset ConnectedAt,
    DateTimeOffset? LastUsedAt,
    AgentConnectionState State);
