namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// The reserved OAuth client and connection shape for MCP gateway authentication (contract C4).
public static class McpGatewayClient
{
    public const string ClientId = "mcp-gateway";

    public const string ClientName = "MCP gateway";

    public const string Scope = "read rename";

    public const string ClientSite = "";
}