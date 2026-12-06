using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// SCRIBEWORKS_MCP_GATEWAY_EMAIL_HEADER. Unset (or blank), /mcp ignores an email header and accepts only an agent bearer.
// Set, that header names the caller on requests whose raw path is exactly /mcp. The variable does not make the header
// trustworthy: a proxy in front must write it and strip any copy the client sent, and no client may reach /mcp directly.
[RegisterSingleton]
public sealed class McpGatewaySettings
{
    public const string ExactRequestPath = "/mcp";

    public const string EmailHeaderKey = "SCRIBEWORKS_MCP_GATEWAY_EMAIL_HEADER";

    public string? EmailHeader { get; }

    public McpGatewaySettings(IConfiguration configuration)
    {
        var header = configuration[EmailHeaderKey]?.Trim();
        EmailHeader = string.IsNullOrEmpty(header) ? null : header;
    }
}