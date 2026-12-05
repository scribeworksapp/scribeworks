namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// The two named HTTP clients webhooks are sent through (contract H7). Both wait 10 seconds and never follow a redirect.
// "webhooks" is for personal webhooks and connects only to public addresses; "webhooks-any" is for server webhooks.
public static class WebhookHttp
{
    public const string PERSONAL_CLIENT = "webhooks";

    public const string SERVER_CLIENT = "webhooks-any";

    private static readonly TimeSpan TIMEOUT = TimeSpan.FromSeconds(10);

    public static IServiceCollection AddWebhookHttpClients(this IServiceCollection services)
    {
        services.AddHttpClient(PERSONAL_CLIENT, client => client.Timeout = TIMEOUT)
            .ConfigurePrimaryHttpMessageHandler(provider => new SocketsHttpHandler
            {
                AllowAutoRedirect = false,
                ConnectCallback = provider.GetRequiredService<PublicOnlyConnect>().ConnectAsync,
            });
        services.AddHttpClient(SERVER_CLIENT, client => client.Timeout = TIMEOUT)
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false });
        return services;
    }
}
