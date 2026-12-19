using System.Collections.Frozen;
using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// SCRIBEWORKS_MCP_GATEWAY_EMAIL_HEADER and SCRIBEWORKS_MCP_GATEWAY_AGENT_HEADER / SCRIBEWORKS_MCP_GATEWAY_AGENTS.
// Unset (or blank), /mcp ignores that header and accepts only an agent bearer. A malformed agent map stops startup.
// The variables do not make headers trustworthy: a proxy in front must write them and strip any copy the client sent.
[RegisterSingleton]
public sealed class McpGatewaySettings
{
    public const string ExactRequestPath = "/mcp";

    public const string EmailHeaderKey = "SCRIBEWORKS_MCP_GATEWAY_EMAIL_HEADER";

    public const string AgentHeaderKey = "SCRIBEWORKS_MCP_GATEWAY_AGENT_HEADER";

    public const string AgentsKey = "SCRIBEWORKS_MCP_GATEWAY_AGENTS";

    public string? EmailHeader { get; }

    public string? AgentHeader { get; }

    public IReadOnlyDictionary<string, string> Agents { get; }

    public bool AgentMappingEnabled => AgentHeader is not null && Agents.Count > 0;

    public McpGatewaySettings(IConfiguration configuration)
    {
        var header = configuration[EmailHeaderKey]?.Trim();
        EmailHeader = string.IsNullOrEmpty(header) ? null : header;
        var agentHeader = configuration[AgentHeaderKey]?.Trim();
        AgentHeader = string.IsNullOrEmpty(agentHeader) ? null : agentHeader;
        Agents = ParseAgents(configuration[AgentsKey], AgentsKey);
    }

    private static IReadOnlyDictionary<string, string> ParseAgents(string? raw, string key)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return FrozenDictionary<string, string>.Empty;
        }
        var map = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var segment in raw.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
        {
            var equals = segment.IndexOf('=');
            if (equals <= 0 || equals == segment.Length - 1)
            {
                throw new InvalidOperationException($"{key} is not a comma-separated list of name=email pairs.");
            }
            var name = segment[..equals].Trim();
            if (name.Length == 0)
            {
                throw new InvalidOperationException($"{key} is not a comma-separated list of name=email pairs.");
            }
            var emailRaw = segment[(equals + 1)..].Trim();
            if (McpGatewayEmail.Parse(emailRaw) is not { } email)
            {
                throw new InvalidOperationException($"{key} has an unusable email in pair \"{segment}\".");
            }
            if (!map.TryAdd(name, email))
            {
                throw new InvalidOperationException($"{key} repeats the agent name \"{name}\".");
            }
        }
        return map.ToFrozenDictionary(StringComparer.Ordinal);
    }
}