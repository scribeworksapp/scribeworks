using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Entra;

// Entra application proxy sign-in for native clients, from SCRIBEWORKS_ENTRA_PROXY_* settings. On when all three are present;
// with any one set, the other two are required or startup fails, naming the missing key and never echoing a value.
[RegisterSingleton]
public sealed class EntraProxySettings
{
    public const string TENANT_ID_KEY = "SCRIBEWORKS_ENTRA_PROXY_TENANT_ID";

    public const string CLIENT_ID_KEY = "SCRIBEWORKS_ENTRA_PROXY_CLIENT_ID";

    public const string SCOPE_KEY = "SCRIBEWORKS_ENTRA_PROXY_SCOPE";

    public EntraProxySettings(IConfiguration configuration)
    {
        var parsed = Parse(configuration);
        TenantId = parsed.TenantId;
        ClientId = parsed.ClientId;
        Scope = parsed.Scope;
    }

    private EntraProxySettings(Guid? tenantId, Guid? clientId, string? scope)
    {
        TenantId = tenantId;
        ClientId = clientId;
        Scope = scope;
    }

    public Guid? TenantId { get; }

    public Guid? ClientId { get; }

    public string? Scope { get; }

    public bool IsConfigured => TenantId != null && ClientId != null && Scope != null;

    public static EntraProxySettings Parse(IConfiguration configuration)
    {
        var tenantRaw = Read(configuration, TENANT_ID_KEY);
        var clientRaw = Read(configuration, CLIENT_ID_KEY);
        var scope = Read(configuration, SCOPE_KEY);
        if (tenantRaw is null && clientRaw is null && scope is null)
        {
            return new EntraProxySettings(null, null, null);
        }
        var missing = new List<string>();
        if (tenantRaw is null)
        {
            missing.Add(TENANT_ID_KEY);
        }
        if (clientRaw is null)
        {
            missing.Add(CLIENT_ID_KEY);
        }
        if (scope is null)
        {
            missing.Add(SCOPE_KEY);
        }
        if (missing.Count > 0)
        {
            throw new InvalidOperationException($"{string.Join(", ", missing)} must be set when Entra proxy sign-in is partially configured.");
        }
        if (!Guid.TryParse(tenantRaw, out var tenantId))
        {
            throw new InvalidOperationException($"{TENANT_ID_KEY} must be a GUID.");
        }
        if (!Guid.TryParse(clientRaw, out var clientId))
        {
            throw new InvalidOperationException($"{CLIENT_ID_KEY} must be a GUID.");
        }
        if (scope!.Any(char.IsWhiteSpace))
        {
            throw new InvalidOperationException($"{SCOPE_KEY} must be a non-empty string with no whitespace.");
        }
        return new EntraProxySettings(tenantId, clientId, scope);
    }

    private static string? Read(IConfiguration configuration, string key)
        => configuration[key]?.Trim() is { Length: > 0 } value ? value : null;
}
