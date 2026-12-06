using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Tests.Events;

namespace ScribeWorks.WebApi.Tests.Webhooks;

public static class OutletSwap
{
    // Takes the real webhook outlet out of the event dispatcher, so the recordings a test creates through the API don't write
    // deliveries behind its back. A test that wants the outlet builds it itself.
    public static IServiceCollection WithoutWebhookOutlet(this IServiceCollection services)
    {
        foreach (var outlet in services.Where(d => d.ServiceType == typeof(IEventOutlet) && d.ImplementationType == typeof(WebhookOutlet)).ToList())
        {
            services.Remove(outlet);
        }
        return services;
    }

    // Puts the real webhook outlet back, for a test class that runs whole journeys (WebhooksFixture takes it out).
    public static IServiceCollection WithWebhookOutlet(this IServiceCollection services)
        => services.WithoutWebhookOutlet().AddScoped<IEventOutlet, WebhookOutlet>();

    // Same as WithoutWebhookOutlet, and every event is kept in this outlet for the test to read back.
    public static IServiceCollection WithCapturedEvents(this IServiceCollection services, CapturingOutlet capture)
        => services.WithoutWebhookOutlet().AddSingleton<IEventOutlet>(capture);
}
