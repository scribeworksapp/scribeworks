using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;

namespace ScribeWorks.WebApi.Tests.Webhooks;

[TestFixture]
public class TurnOffTests : WebhooksFixture
{
    private readonly FakeWebhookNotifier _notifier = new();

    protected override void Swap(IServiceCollection services) => services.Swap<IWebhookNotifier>(_notifier);

    private async Task AfterAttemptAsync(string deliveryId, AttemptResult result)
    {
        using var scope = Factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<IDeliveryOutcome>().AfterAttemptAsync(deliveryId, result, false);
    }

    private async Task<(string WebhookId, string DeliveryId)> SeedAsync(int failures, int tries, Action<WebhookDelivery>? edit = null)
    {
        var email = await TestUsers.ApprovedAsync($"turnoff-{Guid.NewGuid():N}@example.test");
        var webhookId = await Kit.SeedWebhookAsync(email, w => w.ConsecutiveFailures = failures);
        var deliveryId = await Kit.SeedDeliveryAsync(webhookId, d =>
        {
            d.Status = DeliveryStatus.Retrying;
            d.Tries = tries;
            edit?.Invoke(d);
        });
        return (webhookId, deliveryId);
    }

    [Test]
    public async Task AfterAttempt_WhenTenthDeliveryFails_ShouldTurnOffAndNotify()
    {
        var (webhookId, deliveryId) = await SeedAsync(failures: 9, tries: 3);

        await AfterAttemptAsync(deliveryId, new AttemptResult(false, 502, null, 90));

        var webhook = await Kit.WebhookAsync(webhookId);
        webhook.ConsecutiveFailures.ShouldBe(10);
        webhook.TurnedOffAt.ShouldBe(Clock.GetUtcNow());
        webhook.TurnedOffReason.ShouldBe("502 Bad Gateway");
        _notifier.TurnedOff.ShouldBe([webhookId]);
    }

    [Test]
    public async Task AfterAttempt_WhenNinthDeliveryFails_ShouldNotTurnOff()
    {
        var (webhookId, deliveryId) = await SeedAsync(failures: 8, tries: 3);

        await AfterAttemptAsync(deliveryId, new AttemptResult(false, null, "connection timed out", 10_000));

        var webhook = await Kit.WebhookAsync(webhookId);
        webhook.ConsecutiveFailures.ShouldBe(9);
        webhook.TurnedOffAt.ShouldBeNull();
        _notifier.TurnedOff.ShouldNotContain(webhookId);
    }

    [Test]
    public async Task AfterAttempt_WhenAlreadyTurnedOff_ShouldNotNotifyAgain()
    {
        var (webhookId, deliveryId) = await SeedAsync(failures: 10, tries: 3);
        var turnedOffAt = Clock.GetUtcNow().AddHours(-1);
        await Kit.SetAsync(webhookId, w => w.TurnedOffAt = turnedOffAt);

        await AfterAttemptAsync(deliveryId, new AttemptResult(false, 500, null, 90));

        (await Kit.WebhookAsync(webhookId)).TurnedOffAt.ShouldBe(turnedOffAt);
        _notifier.TurnedOff.ShouldNotContain(webhookId);
    }

    [TestCase(true)]
    [TestCase(false)]
    public async Task AfterAttempt_WhenTestDelivery_ShouldNeverChangeTheWebhook(bool delivered)
    {
        var (webhookId, deliveryId) = await SeedAsync(failures: 9, tries: 3, d =>
        {
            d.IsTest = true;
            d.Status = DeliveryStatus.Sending;
            d.EventType = "webhook.test";
        });
        var failingSince = Clock.GetUtcNow().AddDays(-1);
        await Kit.SetAsync(webhookId, w => w.FailingSince = failingSince);

        await AfterAttemptAsync(deliveryId, new AttemptResult(delivered, delivered ? 200 : 500, null, 90));

        var delivery = (await Kit.DeliveriesAsync(webhookId)).Single();
        delivery.Status.ShouldBe(delivered ? DeliveryStatus.Delivered : DeliveryStatus.Failed);
        delivery.NextTryAt.ShouldBeNull();
        var webhook = await Kit.WebhookAsync(webhookId);
        webhook.ConsecutiveFailures.ShouldBe(9);
        webhook.FailingSince.ShouldBe(failingSince);
        webhook.TurnedOffAt.ShouldBeNull();
        _notifier.TurnedOff.ShouldNotContain(webhookId);
    }
}
