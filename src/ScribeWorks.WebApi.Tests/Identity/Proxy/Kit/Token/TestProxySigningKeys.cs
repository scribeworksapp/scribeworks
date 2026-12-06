using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy.Kit.Token;

// Stands in for a proxy issuer at the HTTP boundary: serves its discovery document and JWKS (handed to the
// proxy-sign-in-keys client through NamedHandlers), and mints tokens signed with the same RSA key.
public sealed class TestProxySigningKeys : HttpMessageHandler
{
    public const string ISSUER = ProxyApiFixture.PROXY_ISSUER;

    public const string JWKS_URL = "https://login.example.com/jwks";

    public const string DISCOVERY_URL = ISSUER + "/.well-known/openid-configuration";

    private readonly RSA _key = RSA.Create(2048);

    private readonly Queue<IReadOnlyList<string>> _jwksBatches = new();

    private readonly List<string> _requests = [];

    private IReadOnlyList<string> _defaultKids = ["proxy-key-1"];

    private bool _failJwks;

    public string DiscoveredIssuer { get; set; } = ISSUER;

    public string DiscoveredJwksUri { get; set; } = JWKS_URL;

    public IReadOnlyList<string> Requests
    {
        get
        {
            lock (_requests)
            {
                return [.. _requests];
            }
        }
    }

    public int DiscoveryRequestCount => Requests.Count(url => url == DISCOVERY_URL);

    public int JwksRequestCount => Requests.Count(url => url == JWKS_URL);

    public void SetDefaultKids(params string[] kids) => _defaultKids = kids;

    public void EnqueueJwksBatches(params string[][] batches)
    {
        foreach (var batch in batches)
        {
            _jwksBatches.Enqueue(batch);
        }
    }

    public void FailJwks() => _failJwks = true;

    public void Reset()
    {
        lock (_requests)
        {
            _requests.Clear();
        }
        _jwksBatches.Clear();
        _defaultKids = ["proxy-key-1"];
        _failJwks = false;
        DiscoveredIssuer = ISSUER;
        DiscoveredJwksUri = JWKS_URL;
    }

    public string MintToken(string kid, DateTimeOffset issuedAt, string? audience = null, IDictionary<string, object>? claims = null)
    {
        var descriptor = new SecurityTokenDescriptor
        {
            Issuer = ISSUER,
            Audience = audience,
            IssuedAt = issuedAt.UtcDateTime,
            NotBefore = issuedAt.UtcDateTime,
            Expires = issuedAt.UtcDateTime.AddHours(1),
            Claims = claims is null ? new Dictionary<string, object>() : new Dictionary<string, object>(claims),
            SigningCredentials = new SigningCredentials(new RsaSecurityKey(_key) { KeyId = kid }, SecurityAlgorithms.RsaSha256),
        };
        return new JsonWebTokenHandler { SetDefaultTimesOnTokenCreation = false }.CreateToken(descriptor);
    }

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var url = request.RequestUri!.GetLeftPart(UriPartial.Path);
        lock (_requests)
        {
            _requests.Add(url);
        }
        if (request.Method == HttpMethod.Get && url == DISCOVERY_URL)
        {
            return Task.FromResult(Json(new Dictionary<string, object> { ["issuer"] = DiscoveredIssuer, ["jwks_uri"] = DiscoveredJwksUri }));
        }
        if (request.Method == HttpMethod.Get && url == JWKS_URL)
        {
            if (_failJwks)
            {
                return Task.FromResult(new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));
            }
            var kids = _jwksBatches.Count > 0 ? _jwksBatches.Dequeue() : _defaultKids;
            return Task.FromResult(Json(JwksBody(kids)));
        }
        return Task.FromResult(new HttpResponseMessage(HttpStatusCode.NotFound));
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _key.Dispose();
        }
        base.Dispose(disposing);
    }

    private object JwksBody(IReadOnlyList<string> kids)
    {
        var parameters = _key.ExportParameters(includePrivateParameters: false);
        return new
        {
            keys = kids.Select(kid => new
            {
                kty = "RSA",
                use = "sig",
                alg = SecurityAlgorithms.RsaSha256,
                kid,
                n = Base64UrlEncoder.Encode(parameters.Modulus),
                e = Base64UrlEncoder.Encode(parameters.Exponent),
            }).ToArray(),
        };
    }

    private static HttpResponseMessage Json<T>(T body) => new(HttpStatusCode.OK) { Content = JsonContent.Create(body) };
}
