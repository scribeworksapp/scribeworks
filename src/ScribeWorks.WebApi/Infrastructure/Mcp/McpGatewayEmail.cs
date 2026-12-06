namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// One usable email for SCRIBEWORKS_MCP_GATEWAY_EMAIL_HEADER: a single header value that is one bare mailbox, not a list.
public static class McpGatewayEmail
{
    public static string? Parse(string? raw)
    {
        if (raw?.Trim() is not { Length: > 0 } trimmed)
        {
            return null;
        }
        if (trimmed.Contains('<') || trimmed.Contains('>'))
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
        var local = trimmed[..at];
        var domain = trimmed[(at + 1)..];
        if (!IsValidLocal(local) || !IsValidDomain(domain))
        {
            return null;
        }
        return trimmed.ToLowerInvariant();
    }

    private static bool IsValidLocal(string local)
    {
        if (local.Length == 0 || local[0] == '.' || local[^1] == '.' || local.Contains("..", StringComparison.Ordinal))
        {
            return false;
        }
        return local.All(IsDotAtomCharacter);
    }

    private static bool IsDotAtomCharacter(char character)
    {
        if (char.IsAsciiLetterOrDigit(character))
        {
            return true;
        }
        return character is '.' or '!' or '#' or '$' or '%' or '&' or '\'' or '*' or '+' or '-' or '/' or '=' or '?' or '^' or '_'
            or '`' or '{' or '|' or '}' or '~';
    }

    private static bool IsValidDomain(string domain)
    {
        if (!domain.Contains('.', StringComparison.Ordinal))
        {
            return false;
        }
        return domain.Split('.').All(IsValidLabel);
    }

    private static bool IsValidLabel(string label)
    {
        if (label.Length == 0 || label[0] == '-' || label[^1] == '-')
        {
            return false;
        }
        return label.All(character => char.IsAsciiLetterOrDigit(character) || character == '-');
    }
}