namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// The authorization policy on /mcp and the one authentication scheme it accepts. The browser's cookie and a phone's device
// secret are never consulted.
public static class AgentPolicy
{
    public const string NAME = "Agent";

    public const string SCHEME = "AgentBearer";

    public const string MCP_PATH = "/mcp";
}
