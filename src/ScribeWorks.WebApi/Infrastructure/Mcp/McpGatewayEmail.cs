namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// One usable email for SCRIBEWORKS_MCP_GATEWAY_EMAIL_HEADER: a single header value that is one address, not a list.
public static class McpGatewayEmail
{
    public static string? Parse(string? raw)
    {
        if (raw?.Trim() is not { Length: > 0 } trimmed)
        {
            return null;
        }
        if (trimmed.Contains(',') || trimmed.Contains(';') || trimmed.Any(char.IsWhiteSpace))
        {
            return null;
        }
        var at = trimmed.IndexOf('@');
        if (at <= 0 || at != trimmed.LastIndexOf('@') || at == trimmed.Length - 1)
        {
            return null;
        }
        return trimmed.ToLowerInvariant();
    }
}