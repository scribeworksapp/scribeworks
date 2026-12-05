using ScribeWorks.WebApi.Tests.Recordings;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// Base for every webhook test: the recordings plumbing plus the Kit that seeds and reads webhook data.
//
// NamedHandlers and ConfigureTestServices (from ApiTestFixture) stay overridable on purpose: the delivery tasks add the
// stubbed webhook clients, fake DNS and a Swap hook here by overriding them.
public abstract class WebhooksFixture : RecordingsFixture
{
    protected WebhookKit Kit { get; private set; } = null!;

    [OneTimeSetUp]
    public void CreateKit() => Kit = new WebhookKit(Factory.Services, Clock);
}
