namespace ScribeWorks.WebApi.Tests.Agents.EndToEnd;

// What the token endpoint gave an agent.
public sealed record AgentTokens(string ClientId, string Access, string Refresh, string Scope);
