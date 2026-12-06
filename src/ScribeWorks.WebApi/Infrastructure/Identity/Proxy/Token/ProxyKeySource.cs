using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.IdentityModel.Tokens;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy.Token;

// Token mode's signing keys. The set comes from SCRIBEWORKS_AUTH_PROXY_TOKEN_JWKS_URL when it is set, or else from the
// jwks_uri of the issuer's discovery document (<issuer>/.well-known/openid-configuration), whose own issuer must be the
// configured one. Nothing is fetched until the first GetAsync. The set is cached for an hour; a token naming a key id the
// set lacks re-reads it once (and at most once a minute, so junk key ids can't make this host hammer the issuer). A failed
// fetch is not retried for 15 seconds, and is logged once a minute per reason. Every fetch goes through the
// proxy-sign-in-keys client, and only to an address that passes ProxySignInSettings.IsKeyUrl.
[RegisterSingleton(For = typeof(IProxyKeySource))]
public sealed class ProxyKeySource(
    ProxySignInSettings settings,
    IHttpClientFactory httpClients,
    TimeProvider clock,
    ILogger<ProxyKeySource> logger) : IProxyKeySource
{
    private static readonly TimeSpan KEY_LIFETIME = TimeSpan.FromHours(1);

    private static readonly TimeSpan UNKNOWN_KID_REFETCH_GAP = TimeSpan.FromMinutes(1);

    private static readonly TimeSpan FAILURE_BACKOFF = TimeSpan.FromSeconds(15);

    private static readonly TimeSpan LOG_GAP = TimeSpan.FromMinutes(1);

    private readonly SemaphoreSlim _gate = new(1, 1);

    private readonly Dictionary<string, DateTimeOffset> _loggedAt = [];

    private ProxyKeySet? _keys;

    private DateTimeOffset _fetchedAt;

    private DateTimeOffset? _lastUnknownKidFetch;

    private DateTimeOffset? _retryAfter;

    public async Task<ProxyKeySet?> GetAsync(string? keyId, CancellationToken ct)
    {
        if (settings.Mode != ProxySignInMode.Token)
        {
            return null;
        }
        await _gate.WaitAsync(ct);
        try
        {
            var now = clock.GetUtcNow();
            if (_keys is null || now - _fetchedAt >= KEY_LIFETIME)
            {
                await RefreshAsync(now, ct);
            }
            if (keyId is not null && _keys is not null && !HasKey(_keys, keyId) && IsDue(_lastUnknownKidFetch, UNKNOWN_KID_REFETCH_GAP, now))
            {
                _lastUnknownKidFetch = now;
                await RefreshAsync(now, ct);
            }
            return _keys;
        }
        finally
        {
            _gate.Release();
        }
    }

    // A jwks_uri a discovery document may name: a key URL (https, or loopback http, no credentials), and loopback only
    // when the issuer itself is, so a remote document can't make this host probe its own local ports.
    public static bool IsDiscoveredJwksUrl(string issuer, string jwksUri)
        => ProxySignInSettings.IsKeyUrl(jwksUri)
           && (!new Uri(jwksUri).IsLoopback || (Uri.TryCreate(issuer, UriKind.Absolute, out var issuerUri) && issuerUri.IsLoopback));

    private static bool HasKey(ProxyKeySet set, string keyId)
        => set.Keys.Any(key => string.Equals(key.KeyId, keyId, StringComparison.Ordinal));

    private static bool IsDue(DateTimeOffset? last, TimeSpan gap, DateTimeOffset now) => last is null || now - last >= gap;

    // Replaces the cached set on success. A failure keeps the previous set (so known keys keep working) and is backed off.
    private async Task RefreshAsync(DateTimeOffset now, CancellationToken ct)
    {
        if (now < _retryAfter)
        {
            return;
        }
        try
        {
            var json = await FetchJwksAsync(ct);
            var signingKeys = new JsonWebKeySet(json).GetSigningKeys();
            if (signingKeys.Count == 0)
            {
                throw new KeyFetchException("The key set holds no signing keys.");
            }
            _keys = new ProxyKeySet([.. signingKeys], settings.Issuer!);
            _fetchedAt = now;
            _retryAfter = null;
        }
        catch (KeyFetchException e)
        {
            Failed(e.Message, now);
        }
        catch (Exception e) when (e is JsonException or ArgumentException or InvalidOperationException)
        {
            Failed("The key set could not be read.", now);
        }
    }

    private void Failed(string reason, DateTimeOffset now)
    {
        _retryAfter = now + FAILURE_BACKOFF;
        if (!_loggedAt.TryGetValue(reason, out var at) || now - at >= LOG_GAP)
        {
            _loggedAt[reason] = now;
            logger.LogWarning("Proxy sign-in could not load signing keys: {Reason}", reason);
        }
    }

    private async Task<string> FetchJwksAsync(CancellationToken ct)
    {
        if (settings.JwksUrl is { } configured)
        {
            return await GetDocumentAsync(configured, ct);
        }
        var issuer = settings.Issuer!;
        var discovery = await GetDocumentAsync($"{issuer.TrimEnd('/')}/.well-known/openid-configuration", ct);
        string? jwksUri;
        try
        {
            using var document = JsonDocument.Parse(discovery);
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object
                || !string.Equals(Text(root, "issuer"), issuer, StringComparison.Ordinal))
            {
                throw new KeyFetchException(
                    $"The discovery document names an issuer other than {ProxySignInSettings.ISSUER_KEY}, so its keys are not trusted.");
            }
            jwksUri = Text(root, "jwks_uri");
        }
        catch (JsonException)
        {
            throw new KeyFetchException("The discovery document is not valid JSON.");
        }
        if (string.IsNullOrEmpty(jwksUri) || !IsDiscoveredJwksUrl(issuer, jwksUri))
        {
            throw new KeyFetchException(
                "The discovery document's jwks_uri is missing, not https, or loopback for a remote issuer, so it was not fetched.");
        }
        return await GetDocumentAsync(jwksUri, ct);
    }

    private static string? Text(JsonElement root, string name)
        => root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private async Task<string> GetDocumentAsync(string address, CancellationToken ct)
    {
        if (!ProxySignInSettings.IsKeyUrl(address))
        {
            throw new KeyFetchException("A signing-key address is neither https nor loopback http without credentials, so it was not fetched.");
        }
        var uri = new Uri(address);
        using var client = httpClients.CreateClient(ProxyHttpClients.KEYS_CLIENT);
        try
        {
            using var response = await client.GetAsync(uri, ct);
            if (!response.IsSuccessStatusCode)
            {
                throw new KeyFetchException($"The signing-key endpoint {Where(uri)} answered {(int)response.StatusCode}.");
            }
            return await response.Content.ReadAsStringAsync(ct);
        }
        catch (HttpRequestException e)
        {
            throw new KeyFetchException($"The signing-key endpoint {Where(uri)} could not be reached ({e.HttpRequestError}).");
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new KeyFetchException($"The signing-key endpoint {Where(uri)} did not answer in time.");
        }
    }

    private static string Where(Uri uri) => uri.IsDefaultPort ? $"{uri.Host}{uri.AbsolutePath}" : $"{uri.Host}:{uri.Port}{uri.AbsolutePath}";

    public sealed class KeyFetchException(string message) : Exception(message)
    {
    }
}
