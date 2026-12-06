namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

public static class ProxyHttpClients
{
    // The key source's client: a test stubs this socket by name.
    public const string KEYS_CLIENT = "proxy-sign-in-keys";

    private static readonly TimeSpan TIMEOUT = TimeSpan.FromSeconds(10);

    public static IServiceCollection AddProxyHttpClients(this IServiceCollection services)
    {
        // No redirects: a key or discovery URL that redirects would be followed without its https/issuer checks.
        services.AddHttpClient(KEYS_CLIENT, client => client.Timeout = TIMEOUT)
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false });
        return services;
    }
}
