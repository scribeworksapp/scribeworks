using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// Base for every webhook test: the recordings plumbing plus the Kit that seeds and reads webhook data.
//
// Receiver stands in for the socket of both webhook HTTP clients and Hosts is the fake DNS. A test class that needs a fake
// in place of a delivery part overrides Swap (services.Swap<IDeliverySender>(fake)); it is called after the fixture's own
// replacements. ConfigureTestServices is sealed so Swap is the one way in.
public abstract class WebhooksFixture : RecordingsFixture
{
    protected WebhookKit Kit { get; private set; } = null!;

    // Scripted replies and captured requests for every webhook sent.
    protected WebhookReceiver Receiver { get; } = new();

    // What a host name resolves to: a public address unless a test maps it.
    protected FakeHostAddresses Hosts { get; } = new();

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new()
    {
        [WebhookHttp.PERSONAL_CLIENT] = Receiver,
        [WebhookHttp.SERVER_CLIENT] = Receiver,
    };

    protected sealed override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.Swap<IHostAddresses>(Hosts);
        // Recordings a test creates through the API would otherwise make the real outlet write deliveries in the
        // background, racing the Kit's seeded rows. A test class that wants the real outlet adds it back in Swap.
        services.WithoutWebhookOutlet();
        Swap(services);
    };

    [OneTimeSetUp]
    public void CreateKit() => Kit = new WebhookKit(Factory.Services, Clock);

    // Replace a delivery part or a service with a fake for this test class.
    protected virtual void Swap(IServiceCollection services)
    {
    }
}
