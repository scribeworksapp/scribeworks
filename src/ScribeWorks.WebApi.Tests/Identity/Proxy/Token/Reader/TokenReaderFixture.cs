using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit.Token;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy.Token.Reader;

// Token mode with the real reader and key source, the issuer's keys served at the HTTP boundary.
public abstract class TokenReaderFixture : ProxyApiFixture
{
    protected const string AUDIENCE = "scribeworks-prod";

    protected TestProxySigningKeys Keys { get; } = new();

    protected override ProxySignInMode ProxyMode => ProxySignInMode.Token;

    protected override bool UseFakeReader => false;

    protected override Dictionary<string, string?> MoreConfig => new() { [ProxySignInSettings.AUDIENCE_KEY] = AUDIENCE };

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new() { [ProxyHttpClients.KEYS_CLIENT] = Keys };

    [SetUp]
    public void ResetKeys() => Keys.Reset();

    [OneTimeTearDown]
    public void DisposeKeys() => Keys.Dispose();

    protected string Mint(string? audience = AUDIENCE, string? email = "joel@acme.example", string? name = "Joel", DateTimeOffset? issuedAt = null)
    {
        var claims = new Dictionary<string, object>();
        if (email is not null)
        {
            claims["email"] = email;
        }
        if (name is not null)
        {
            claims["name"] = name;
        }
        return Keys.MintToken("7f3a-key", issuedAt ?? Clock.GetUtcNow(), audience, claims);
    }

    protected Task<ProxyRead> ReadAsync(string? headerValue)
    {
        var context = new DefaultHttpContext { Request = { Path = "/api/me" } };
        if (headerValue is not null)
        {
            context.Request.Headers[PROXY_TOKEN_HEADER] = headerValue;
        }
        return Factory.Services.GetRequiredService<IProxyTokenReader>().ReadAsync(context.Request, CancellationToken.None);
    }

    protected static IEnumerable<(string Name, ProxyCheckOutcome Outcome)> Outcomes(ProxyRead read)
        => read.Checks.Select(check => (check.Name, check.Outcome));
}
