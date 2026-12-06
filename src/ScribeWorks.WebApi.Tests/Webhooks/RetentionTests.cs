using ScribeWorks.WebApi.Features.Webhooks;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// The hourly sweep that deletes deliveries older than 30 days, with their tries (D8, D21).
[TestFixture]
public class RetentionTests : WebhooksFixture
{
    [Test]
    public async Task Sweep_WhenOlderThan30Days_ShouldDeleteDeliveriesAndAttempts()
    {
        var owner = await TestUsers.ApprovedAsync("sweep-old@example.test");
        var webhook = await Kit.SeedWebhookAsync(owner);
        var old = await Kit.SeedDeliveryAsync(webhook, d => d.CreatedAt = Clock.GetUtcNow() - RetentionSweep.KEEP_FOR - TimeSpan.FromMinutes(1));
        await Kit.SeedAttemptAsync(old);
        await Kit.SeedAttemptAsync(old, a => a.Number = 2);
        await Client.GetAsync("/api/me");

        Clock.Advance(RetentionSweep.PERIOD);

        await Kit.EventuallyAsync(async () => (await Kit.DeliveriesAsync(webhook)).Count == 0, "the old delivery to be deleted");
        (await Kit.AttemptsAsync(old)).ShouldBeEmpty();
        (await Kit.WebhookAsync(webhook)).DeletedAt.ShouldBeNull();
    }

    [Test]
    public async Task Sweep_WhenNewer_ShouldKeepThem()
    {
        var owner = await TestUsers.ApprovedAsync("sweep-new@example.test");
        var webhook = await Kit.SeedWebhookAsync(owner);
        var recent = await Kit.SeedDeliveryAsync(webhook, d => d.CreatedAt = Clock.GetUtcNow() - RetentionSweep.KEEP_FOR + TimeSpan.FromHours(2));
        await Kit.SeedAttemptAsync(recent);
        var stale = await Kit.SeedDeliveryAsync(webhook, d => d.CreatedAt = Clock.GetUtcNow() - RetentionSweep.KEEP_FOR - TimeSpan.FromMinutes(1));
        await Client.GetAsync("/api/me");

        // Waiting for the stale one to go proves a round ran, so the recent one was looked at and left alone.
        Clock.Advance(RetentionSweep.PERIOD);

        await Kit.EventuallyAsync(async () => (await Kit.DeliveriesAsync(webhook)).All(d => d.Id != stale), "the sweep to run");
        (await Kit.DeliveriesAsync(webhook)).Select(d => d.Id).ShouldBe([recent]);
        (await Kit.AttemptsAsync(recent)).Count.ShouldBe(1);
    }
}
