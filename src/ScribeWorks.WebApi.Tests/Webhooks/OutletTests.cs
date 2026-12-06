using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Tests.Events;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// The webhook outlet (H7): which webhooks an event reaches, and what is written for each. The payload builder and the sender
// are fakes, so these tests look at the delivery rows and the calls only. The real outlet is built by hand, because it is
// taken out of the dispatcher (the recordings made here would otherwise raise events into it).
[TestFixture]
public class OutletTests : WebhooksFixture
{
    private readonly CapturingOutlet _events = new();
    private readonly FakePayloadBuilder _payloads = new();
    private readonly ThrowingPayloads _throwing;
    private readonly FakeDeliverySender _sender = new();

    public OutletTests() => _throwing = new ThrowingPayloads(_payloads);

    protected override void Swap(IServiceCollection services)
    {
        services.WithCapturedEvents(_events);
        services.Swap<IPayloadBuilder>(_throwing);
        services.Swap<IDeliverySender>(_sender);
    }

    [Test]
    public async Task Handle_WhenPersonalWebhookMatches_ShouldDeliverOnlyToItsOwner()
    {
        var owner = await TestUsers.ApprovedAsync("outlet-owner@example.test");
        var other = await TestUsers.ApprovedAsync("outlet-other@example.test");
        var mine = await Kit.SeedWebhookAsync(owner);
        var theirs = await Kit.SeedWebhookAsync(other);
        _payloads.SetBody(EventTypes.TRANSCRIPT_READY, "{\"type\":\"transcript.ready\"}");
        var (_, transcriptReady, _) = await CreateAsync(owner, "outlet-personal");

        await HandleAsync(transcriptReady);

        var delivery = (await Kit.DeliveriesAsync(mine)).ShouldHaveSingleItem();
        delivery.Status.ShouldBe(DeliveryStatus.Sending);
        delivery.EventId.ShouldBe(transcriptReady.Id);
        delivery.EventType.ShouldBe(EventTypes.TRANSCRIPT_READY);
        delivery.RecordingId.ShouldBe(transcriptReady.RecordingId);
        delivery.RecordingTitle.ShouldBe("Plaud · 5 Dec 07:15");
        delivery.OwnerName.ShouldNotBeNullOrEmpty();
        delivery.Body.ShouldBe("{\"type\":\"transcript.ready\"}");
        delivery.Tries.ShouldBe(0);
        (await Kit.DeliveriesAsync(theirs)).ShouldBeEmpty();
        _sender.Calls.ShouldContain((delivery.Id, false));
        _sender.Calls.Count(c => c.DeliveryId == delivery.Id).ShouldBe(1);
        _payloads.Built.ShouldContain(b => b.WebhookId == mine && b.Event.Id == transcriptReady.Id);
    }

    [Test]
    public async Task Handle_WhenServerWebhook_ShouldGetEveryonesRecordings()
    {
        var admin = await TestUsers.AdminAsync();
        var first = await TestUsers.ApprovedAsync("outlet-server-first@example.test");
        var second = await TestUsers.ApprovedAsync("outlet-server-second@example.test");
        var server = await Kit.SeedWebhookAsync(admin, w => w.Scope = WebhookScope.Server);
        var (_, firstEvent, _) = await CreateAsync(first, "outlet-server-1");
        var (_, secondEvent, _) = await CreateAsync(second, "outlet-server-2");

        await HandleAsync(firstEvent);
        await HandleAsync(secondEvent);

        var deliveries = await Kit.DeliveriesAsync(server);
        deliveries.Select(d => d.EventId).ShouldBe([firstEvent.Id, secondEvent.Id], ignoreOrder: true);
        deliveries.ShouldAllBe(d => d.Status == DeliveryStatus.Sending);
        deliveries.ShouldAllBe(d => _sender.Calls.Any(c => c.DeliveryId == d.Id && !c.IsRedelivery));
    }

    [Test]
    public async Task Handle_WhenEventNotSelectedOrWebhookOffOrDeleted_ShouldWriteNothing()
    {
        var owner = await TestUsers.ApprovedAsync("outlet-nothing@example.test");
        var notSelected = await Kit.SeedWebhookAsync(owner, w => w.Events = EventTypes.RECORDING_DELETED);
        var inactive = await Kit.SeedWebhookAsync(owner, w => w.Active = false);
        var turnedOff = await Kit.SeedWebhookAsync(owner, w => w.TurnedOffAt = Clock.GetUtcNow());
        var deleted = await Kit.SeedWebhookAsync(owner, w => w.DeletedAt = Clock.GetUtcNow());
        var (_, transcriptReady, _) = await CreateAsync(owner, "outlet-nothing");
        var callsBefore = _sender.Calls.Count;

        await HandleAsync(transcriptReady);

        foreach (var id in new[] { notSelected, inactive, turnedOff, deleted })
        {
            (await Kit.DeliveriesAsync(id)).ShouldBeEmpty();
        }
        _sender.Calls.Count.ShouldBe(callsBefore);
    }

    [Test]
    public async Task Handle_WhenRecordingOptedOut_ShouldLogSkippedAndSendNothing()
    {
        var owner = await TestUsers.ApprovedAsync("outlet-optout@example.test");
        var personal = await Kit.SeedWebhookAsync(owner);
        var server = await Kit.SeedWebhookAsync(await TestUsers.AdminAsync(), w => w.Scope = WebhookScope.Server);
        var (recording, transcriptReady, _) = await CreateAsync(owner, "outlet-optout");
        await Kit.SetSendToWebhooksAsync(recording, false);
        var callsBefore = _sender.Calls.Count;
        var builtBefore = _payloads.Built.Count;

        await HandleAsync(transcriptReady);

        foreach (var id in new[] { personal, server })
        {
            var delivery = (await Kit.DeliveriesAsync(id)).ShouldHaveSingleItem();
            delivery.Status.ShouldBe(DeliveryStatus.Skipped);
            delivery.SkipReason.ShouldBe("opted out");
            delivery.Body.ShouldBeNull();
            delivery.Tries.ShouldBe(0);
            (await Kit.AttemptsAsync(delivery.Id)).ShouldBeEmpty();
        }
        _sender.Calls.Count.ShouldBe(callsBefore);
        _payloads.Built.Count.ShouldBe(builtBefore);
    }

    [Test]
    public async Task Handle_WhenRecordingWasDeleted_ShouldStillDeliverTheEventWithItsTitle()
    {
        var owner = await TestUsers.ApprovedAsync("outlet-deleted@example.test");
        var id = await Kit.SeedWebhookAsync(owner, w => w.Events = EventTypes.RECORDING_DELETED);
        var (recording, _, _) = await CreateAsync(owner, "outlet-deleted");
        (await ClientFor(owner).DeleteAsync($"/api/recordings/{recording}")).EnsureSuccessStatusCode();
        var deleted = await NextOfTypeAsync(EventTypes.RECORDING_DELETED);

        await HandleAsync(deleted);

        var delivery = (await Kit.DeliveriesAsync(id)).ShouldHaveSingleItem();
        delivery.EventType.ShouldBe(EventTypes.RECORDING_DELETED);
        delivery.RecordingTitle.ShouldBe("Plaud · 5 Dec 07:15");
        delivery.Status.ShouldBe(DeliveryStatus.Sending);
    }

    [Test]
    public async Task Handle_WhenSendingToOneWebhookThrows_ShouldStillReachTheNext()
    {
        var owner = await TestUsers.ApprovedAsync("outlet-throws@example.test");
        var first = await Kit.SeedWebhookAsync(owner);
        var second = await Kit.SeedWebhookAsync(owner);
        _throwing.ThrowFor(first);
        var (_, transcriptReady, _) = await CreateAsync(owner, "outlet-throws");

        await HandleAsync(transcriptReady);

        (await Kit.DeliveriesAsync(first)).ShouldBeEmpty();
        (await Kit.DeliveriesAsync(second)).ShouldHaveSingleItem().Status.ShouldBe(DeliveryStatus.Sending);
    }

    private async Task<(Guid Recording, RecordingEvent TranscriptReady, RecordingEvent Uploaded)> CreateAsync(string email, string externalId)
    {
        var id = await CreateAsync(ClientFor(email), NewRequest(externalId));
        var transcriptReady = await NextOfTypeAsync(EventTypes.TRANSCRIPT_READY);
        var uploaded = await NextOfTypeAsync(EventTypes.RECORDING_UPLOADED);
        return (id, transcriptReady, uploaded);
    }

    private async Task<RecordingEvent> NextOfTypeAsync(string type)
    {
        while (true)
        {
            var e = await _events.NextAsync();
            if (e.Type == type)
            {
                return e;
            }
        }
    }

    private async Task HandleAsync(RecordingEvent e)
    {
        using var scope = Factory.Services.CreateScope();
        var outlet = ActivatorUtilities.CreateInstance<WebhookOutlet>(scope.ServiceProvider);
        await outlet.HandleAsync(e, CancellationToken.None);
    }

    // The fake builder, except that it fails for the webhooks a test names.
    private sealed class ThrowingPayloads(FakePayloadBuilder inner) : IPayloadBuilder
    {
        private readonly HashSet<string> _failing = [];

        public void ThrowFor(string webhookId) => _failing.Add(webhookId);

        public Task<string> BuildAsync(RecordingEvent e, Webhook webhook)
            => _failing.Contains(webhook.Id) ? throw new InvalidOperationException("The builder failed.") : inner.BuildAsync(e, webhook);

        public string Sample(string type, bool includeText) => inner.Sample(type, includeText);

        public string Test(string type, Webhook webhook) => inner.Test(type, webhook);
    }
}
