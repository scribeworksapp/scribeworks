namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy.Header;

public static class ProxyEmail
{
    // The email trimmed and lower-cased, or null when it isn't a usable address (blank, whitespace inside, not exactly one @
    // with something on each side).
    public static string? Normalise(string? value)
    {
        var trimmed = value?.Trim();
        if (string.IsNullOrEmpty(trimmed) || trimmed.Any(char.IsWhiteSpace))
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
