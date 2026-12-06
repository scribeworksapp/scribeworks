using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;

namespace ScribeWorks.WebApi.Tests.Webhooks;

[TestFixture]
public class RetryTests : WebhooksFixture
{
    private static readonly AttemptResult FAILED = new(false, 502, null, 90);

    private readonly FakeDeliverySender _sender = new();

    private readonly FakeWebhookNotifier _notifier = new();

    protected override void Swap(IServiceCollection services)
    {
        services.Swap<IDeliverySender>(_sender);
        services.Swap<IWebhookNotifier>(_notifier);
    }

    private IRetrySchedule Schedule => Factory.Services.GetRequiredService<RetryScheduleProvider>().Current;

    private async Task AfterAttemptAsync(string deliveryId, AttemptResult result, bool isRedelivery = false)
    {
        using var scope = Factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<IDeliveryOutcome>().AfterAttemptAsync(deliveryId, result, isRedelivery);
    }

    private async Task<(string WebhookId, string DeliveryId)> SeedAsync(int tries, DeliveryStatus status = DeliveryStatus.Sending,
        Action<Webhook>? editWebhook = null, Action<WebhookDelivery>? editDelivery = null)
    {
        var email = await TestUsers.ApprovedAsync($"retry-{Guid.NewGuid():N}@example.test");
        var webhookId = await Kit.SeedWebhookAsync(email, editWebhook);
        var deliveryId = await Kit.SeedDeliveryAsync(webhookId, d =>
        {
            d.Status = status;
            d.Tries = tries;
            editDelivery?.Invoke(d);
        });
        return (webhookId, deliveryId);
    }

    private Task<string> SeedDeliveryAsync(string webhookId, DeliveryStatus status, int tries, DateTimeOffset? nextTryAt = null)
        => Kit.SeedDeliveryAsync(webhookId, d =>
        {
            d.Status = status;
            d.Tries = tries;
            d.NextTryAt = nextTryAt;
        });

    private async Task<WebhookDelivery> DeliveryAsync(string webhookId, string deliveryId)
        => (await Kit.DeliveriesAsync(webhookId)).Single(d => d.Id == deliveryId);

    [Test]
    public async Task AfterAttempt_WhenDelivered_ShouldClearTheFailingState()
    {
        var (webhookId, deliveryId) = await SeedAsync(2, editWebhook: w =>
        {
            w.ConsecutiveFailures = 3;
            w.FailingSince = Clock.GetUtcNow().AddHours(-2);
        });

        await AfterAttemptAsync(deliveryId, new AttemptResult(true, 200, null, 120));

        var delivery = await DeliveryAsync(webhookId, deliveryId);
        delivery.Status.ShouldBe(DeliveryStatus.Delivered);
        delivery.Tries.ShouldBe(3);
        delivery.LastStatusCode.ShouldBe(200);
        delivery.NextTryAt.ShouldBeNull();
        var webhook = await Kit.WebhookAsync(webhookId);
        webhook.ConsecutiveFailures.ShouldBe(0);
        webhook.FailingSince.ShouldBeNull();
    }

    [Test]
    public async Task AfterAttempt_WhenFirstTryFails_ShouldRetryInOneMinute()
    {
        var (webhookId, deliveryId) = await SeedAsync(0);

        await AfterAttemptAsync(deliveryId, FAILED);

        await ShouldBeRetryingAsync(webhookId, deliveryId, tries: 1, TimeSpan.FromMinutes(1));
        (await DeliveryAsync(webhookId, deliveryId)).Status.ShouldBe(DeliveryStatus.Retrying);
    }

    [Test]
    public async Task AfterAttempt_WhenSecondTryFails_ShouldRetryInOneHour()
    {
        var (webhookId, deliveryId) = await SeedAsync(1, DeliveryStatus.Retrying);

        await AfterAttemptAsync(deliveryId, FAILED);

        await ShouldBeRetryingAsync(webhookId, deliveryId, tries: 2, TimeSpan.FromHours(1));
        (await DeliveryAsync(webhookId, deliveryId)).Status.ShouldBe(DeliveryStatus.Retrying);
    }

    [Test]
    public async Task AfterAttempt_WhenThirdTryFails_ShouldRetryInSixHours()
    {
        var (webhookId, deliveryId) = await SeedAsync(2, DeliveryStatus.Retrying);

        await AfterAttemptAsync(deliveryId, new AttemptResult(false, null, "connection timed out", 10_000));

        await ShouldBeRetryingAsync(webhookId, deliveryId, tries: 3, TimeSpan.FromHours(6));
        (await DeliveryAsync(webhookId, deliveryId)).LastError.ShouldBe("connection timed out");
    }

    [Test]
    public async Task AfterAttempt_WhenFourthTryFails_ShouldBeFailedAndCountOne()
    {
        var (webhookId, deliveryId) = await SeedAsync(3, DeliveryStatus.Retrying, w => w.ConsecutiveFailures = 4);

        await AfterAttemptAsync(deliveryId, FAILED);

        var delivery = await DeliveryAsync(webhookId, deliveryId);
        delivery.Status.ShouldBe(DeliveryStatus.Failed);
        delivery.Tries.ShouldBe(4);
        delivery.NextTryAt.ShouldBeNull();
        delivery.LastError.ShouldBe("502 Bad Gateway");
        (await Schedule.RemoveAsync(deliveryId)).ShouldBeFalse();
        var webhook = await Kit.WebhookAsync(webhookId);
        webhook.ConsecutiveFailures.ShouldBe(5);
        webhook.FailingSince.ShouldNotBeNull();
        webhook.TurnedOffAt.ShouldBeNull();
    }

    [Test]
    public async Task AfterAttempt_WhenRedeliveryFails_ShouldNotRetryOrCount()
    {
        var (webhookId, deliveryId) = await SeedAsync(4, DeliveryStatus.Failed, w => w.ConsecutiveFailures = 9);

        await AfterAttemptAsync(deliveryId, FAILED, isRedelivery: true);

        var delivery = await DeliveryAsync(webhookId, deliveryId);
        delivery.Status.ShouldBe(DeliveryStatus.Failed);
        delivery.NextTryAt.ShouldBeNull();
        (await Schedule.RemoveAsync(deliveryId)).ShouldBeFalse();
        var webhook = await Kit.WebhookAsync(webhookId);
        webhook.ConsecutiveFailures.ShouldBe(9);
        webhook.TurnedOffAt.ShouldBeNull();
        webhook.FailingSince.ShouldNotBeNull();
    }

    [Test]
    public async Task AfterAttempt_WhenRedeliveryWorks_ShouldClearTheFailingState()
    {
        var (webhookId, deliveryId) = await SeedAsync(4, DeliveryStatus.Failed, w =>
        {
            w.ConsecutiveFailures = 6;
            w.FailingSince = Clock.GetUtcNow().AddDays(-1);
        });

        await AfterAttemptAsync(deliveryId, new AttemptResult(true, 204, null, 80), isRedelivery: true);

        (await DeliveryAsync(webhookId, deliveryId)).Status.ShouldBe(DeliveryStatus.Delivered);
        var webhook = await Kit.WebhookAsync(webhookId);
        webhook.ConsecutiveFailures.ShouldBe(0);
        webhook.FailingSince.ShouldBeNull();
    }

    [Test]
    public async Task RetryNow_WhenRetrying_ShouldSendAtOnce()
    {
        var email = await TestUsers.ApprovedAsync("retry-now@example.test");
        var webhookId = await Kit.SeedWebhookAsync(email);
        var first = await SeedDeliveryAsync(webhookId, DeliveryStatus.Retrying, 1);
        var second = await SeedDeliveryAsync(webhookId, DeliveryStatus.Retrying, 2);
        var failed = await SeedDeliveryAsync(webhookId, DeliveryStatus.Failed, 4);
        await Schedule.ScheduleAsync(first, Clock.GetUtcNow().AddHours(1));
        await Schedule.ScheduleAsync(second, Clock.GetUtcNow().AddHours(6));

        var response = await ClientFor(email).PostAsync($"/api/webhooks/{webhookId}/retry-now", null);

        response.StatusCode.ShouldBe(System.Net.HttpStatusCode.NoContent);
        _sender.Calls.Where(c => c.DeliveryId is var id && (id == first || id == second)).Select(c => c.DeliveryId)
            .ShouldBe([first, second], ignoreOrder: true);
        _sender.Calls.ShouldNotContain(c => c.DeliveryId == failed);
        _sender.Calls.ShouldAllBe(c => !c.IsRedelivery);
        (await Schedule.RemoveAsync(first)).ShouldBeFalse();
    }

    [Test]
    public async Task RetryNow_WhenThePumpAlreadyTookIt_ShouldNotSendTwice()
    {
        var email = await TestUsers.ApprovedAsync("retry-now-taken@example.test");
        var webhookId = await Kit.SeedWebhookAsync(email);
        var deliveryId = await SeedDeliveryAsync(webhookId, DeliveryStatus.Retrying, 1);
        // Never scheduled: the pump took it off the schedule already.

        var response = await ClientFor(email).PostAsync($"/api/webhooks/{webhookId}/retry-now", null);

        response.StatusCode.ShouldBe(System.Net.HttpStatusCode.NoContent);
        _sender.Calls.ShouldNotContain(c => c.DeliveryId == deliveryId);
    }

    [Test]
    public async Task Pump_WhenClockPassesTheDueTime_ShouldSendOnce()
    {
        var (_, deliveryId) = await SeedAsync(1, DeliveryStatus.Retrying);
        await Schedule.ScheduleAsync(deliveryId, Clock.GetUtcNow().AddMinutes(1));

        _sender.Calls.ShouldNotContain(c => c.DeliveryId == deliveryId);
        await Kit.EventuallyAsync(() =>
        {
            Clock.Advance(RetryPump.INTERVAL);
            return Task.FromResult(_sender.Calls.Any(c => c.DeliveryId == deliveryId));
        }, "the pump to send the due retry");

        Clock.Advance(RetryPump.INTERVAL * 8);
        (await Schedule.RemoveAsync(deliveryId)).ShouldBeFalse();
        _sender.Calls.Count(c => c.DeliveryId == deliveryId).ShouldBe(1);
        _sender.Calls.Single(c => c.DeliveryId == deliveryId).IsRedelivery.ShouldBeFalse();
    }

    [Test]
    public async Task Pump_WhenWebhookWasTurnedOff_ShouldFailWithoutSending()
    {
        var (webhookId, deliveryId) = await SeedAsync(1, DeliveryStatus.Retrying,
            w => w.TurnedOffAt = Clock.GetUtcNow());
        await Schedule.ScheduleAsync(deliveryId, Clock.GetUtcNow().AddMinutes(1));

        await Kit.EventuallyAsync(async () =>
        {
            Clock.Advance(RetryPump.INTERVAL);
            return (await DeliveryAsync(webhookId, deliveryId)).Status == DeliveryStatus.Failed;
        }, "the pump to fail the retry of a turned-off webhook");

        _sender.Calls.ShouldNotContain(c => c.DeliveryId == deliveryId);
        var delivery = await DeliveryAsync(webhookId, deliveryId);
        delivery.NextTryAt.ShouldBeNull();
        (await Kit.WebhookAsync(webhookId)).ConsecutiveFailures.ShouldBe(0);
    }

    [Test]
    public async Task Restart_WhenDeliveriesWereRetrying_ShouldPutThemBackOnTheScheduleAtNextTryAt()
    {
        var future = Clock.GetUtcNow().AddHours(3);
        var past = Clock.GetUtcNow().AddMinutes(-30);
        var (webhookId, later) = await SeedAsync(2, DeliveryStatus.Retrying, w => w.ConsecutiveFailures = 2, d => d.NextTryAt = future);
        var earlier = await SeedDeliveryAsync(webhookId, DeliveryStatus.Retrying, 1, past);

        await RunRestartSweepAsync();

        var dueNow = await Schedule.TakeDueAsync(Clock.GetUtcNow());
        dueNow.ShouldContain(earlier);
        dueNow.ShouldNotContain(later);
        (await Schedule.TakeDueAsync(future)).ShouldContain(later);
        (await DeliveryAsync(webhookId, earlier)).Status.ShouldBe(DeliveryStatus.Retrying);
        (await DeliveryAsync(webhookId, later)).Status.ShouldBe(DeliveryStatus.Retrying);
        (await Kit.WebhookAsync(webhookId)).ConsecutiveFailures.ShouldBe(2);
    }

    [Test]
    public async Task Restart_WhenDeliveryWasLeftSending_ShouldPutItBackDueNow()
    {
        var (webhookId, deliveryId) = await SeedAsync(0, DeliveryStatus.Sending);

        await RunRestartSweepAsync();

        (await Schedule.TakeDueAsync(Clock.GetUtcNow())).ShouldContain(deliveryId);
        var delivery = await DeliveryAsync(webhookId, deliveryId);
        delivery.Status.ShouldBe(DeliveryStatus.Sending);
        delivery.LastError.ShouldBeNull();
        (await Kit.WebhookAsync(webhookId)).ConsecutiveFailures.ShouldBe(0);
    }

    private async Task RunRestartSweepAsync()
    {
        var sweep = Factory.Services.GetServices<IHostedService>().OfType<RestartSweep>().Single();
        await sweep.StartAsync(CancellationToken.None);
    }

    private async Task ShouldBeRetryingAsync(string webhookId, string deliveryId, int tries, TimeSpan wait)
    {
        var delivery = await DeliveryAsync(webhookId, deliveryId);
        delivery.Status.ShouldBe(DeliveryStatus.Retrying);
        delivery.Tries.ShouldBe(tries);
        delivery.NextTryAt.ShouldBe(Clock.GetUtcNow() + wait);
        (await Kit.WebhookAsync(webhookId)).FailingSince.ShouldNotBeNull();
        (await Kit.WebhookAsync(webhookId)).ConsecutiveFailures.ShouldBe(0);
        (await Schedule.TakeDueAsync(Clock.GetUtcNow() + wait - TimeSpan.FromSeconds(1))).ShouldNotContain(deliveryId);
        (await Schedule.TakeDueAsync(Clock.GetUtcNow() + wait)).ShouldContain(deliveryId);
    }
}
