using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy.Token;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;
using ScribeWorks.WebApi.Tests.Identity.Proxy.Kit.Token;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy.Token.KeySource;

// Token mode with the issuer's keys served at the HTTP boundary. Most tests build their own ProxyKeySource from the host's
// client factory and clock, so each starts with an empty cache and chooses its own settings; Registered resolves the
// singleton the app itself uses.
public abstract class KeySourceFixture : ProxyApiFixture
{
    protected TestProxySigningKeys Keys { get; } = new();

    protected CapturingLogger<ProxyKeySource> Logs { get; private set; } = null!;

    protected override ProxySignInMode ProxyMode => ProxySignInMode.Token;

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new() { [ProxyHttpClients.KEYS_CLIENT] = Keys };

    protected IProxyKeySource Registered => Factory.Services.GetRequiredService<IProxyKeySource>();

    [SetUp]
    public void ResetKeys()
    {
        Keys.Reset();
        Logs = new CapturingLogger<ProxyKeySource>();
    }

    [OneTimeTearDown]
    public void DisposeKeys() => Keys.Dispose();

    // A fresh key source for these settings (token mode, the test issuer, plus whatever is given).
    protected ProxyKeySource NewSource(string? jwksUrl = null)
    {
        var config = new Dictionary<string, string?>
        {
            [ProxySignInSettings.TOKEN_HEADER_KEY] = PROXY_TOKEN_HEADER,
            [ProxySignInSettings.ISSUER_KEY] = PROXY_ISSUER,
            [ProxySignInSettings.JWKS_URL_KEY] = jwksUrl,
        };
        var settings = ProxySignInSettings.Parse(new ConfigurationBuilder().AddInMemoryCollection(config).Build());
        return new ProxyKeySource(settings, Factory.Services.GetRequiredService<IHttpClientFactory>(), Clock, Logs);
    }
}
