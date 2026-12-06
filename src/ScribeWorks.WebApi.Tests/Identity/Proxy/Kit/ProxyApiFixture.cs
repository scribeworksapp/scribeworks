using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;
using ScribeWorks.WebApi.Tests.Auth;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

// A fixture with proxy sign-in on. ProxyMode picks header (default) or token; UseFakeReader (default true) swaps both mode
// readers for FakeProxyReader, and a test of a real reader turns it off. The Test scheme outranks every selector rule, so
// requests that test proxy, key or app-path behaviour must never carry X-Test-User: use ProxyClient, CookieClient or
// AnonymousClient, never ClientFor.
public abstract class ProxyApiFixture : ApiTestFixture
{
    public const string PROXY_EMAIL_HEADER = "X-Auth-Request-Email";

    public const string PROXY_TOKEN_HEADER = "X-Forwarded-Access-Token";

    public const string PROXY_ISSUER = "https://login.example.com";

    protected virtual ProxySignInMode ProxyMode => ProxySignInMode.Header;

    protected virtual bool UseFakeReader => true;

    // Further configuration and services for a fixture that needs more, applied after the proxy's own.
    protected virtual Dictionary<string, string?> MoreConfig => [];

    protected virtual void MoreServices(IServiceCollection services)
    {
    }

    protected sealed override Dictionary<string, string?> ExtraConfig
    {
        get
        {
            var config = ProxyMode == ProxySignInMode.Token
                ? new Dictionary<string, string?>
                {
                    [ProxySignInSettings.TOKEN_HEADER_KEY] = PROXY_TOKEN_HEADER,
                    [ProxySignInSettings.ISSUER_KEY] = PROXY_ISSUER,
                }
                : new() { [ProxySignInSettings.EMAIL_HEADER_KEY] = PROXY_EMAIL_HEADER };
            foreach (var (key, value) in MoreConfig)
            {
                config[key] = value;
            }
            return config;
        }
    }

    protected sealed override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        TestRemoteAddress.AddTo(services);
        if (UseFakeReader)
        {
            services.RemoveAll<IProxyTokenReader>();
            services.RemoveAll<IProxyHeaderReader>();
            services.AddSingleton<FakeProxyReader>();
            services.AddSingleton<IProxyTokenReader>(provider => provider.GetRequiredService<FakeProxyReader>());
            services.AddSingleton<IProxyHeaderReader>(provider => provider.GetRequiredService<FakeProxyReader>());
        }
        MoreServices(services);
    };

    // A client the fake reader reads as this person: the proxy's identity, and no cookie yet.
    protected HttpClient ProxyClient(string email, string? name = null)
    {
        var client = Factory.CreateClient();
        client.DefaultRequestHeaders.Add(FakeProxyReader.EMAIL_HEADER, email);
        if (name != null)
        {
            client.DefaultRequestHeaders.Add(FakeProxyReader.NAME_HEADER, name);
        }
        return client;
    }

    // A client that keeps cookies, signed in once through the session-cookie probe (Google is ruled out in proxy mode, so
    // this is the only cookie source). X-Test-User is on that one request only.
    protected async Task<HttpClient> CookieClient(string? email = null)
    {
        var client = Factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/probes/session-cookie");
        request.Headers.Add(TestAuthHandler.HEADER, email ?? ADMIN_EMAIL);
        (await client.SendAsync(request)).EnsureSuccessStatusCode();
        return client;
    }
}
