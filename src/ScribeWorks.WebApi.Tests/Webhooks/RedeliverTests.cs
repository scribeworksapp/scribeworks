using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Webhooks;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// Redeliver (H4): sends a past delivery again and replies with its detail. The sender and the log are fakes, so these tests
// look at what Redeliver asked them for, and at the schedule.
[TestFixture]
public class RedeliverTests : WebhooksFixture
{
    private readonly FakeDeliverySender _sender = new();

    private readonly FakeDeliveryLog _log = new();

    protected override void Swap(IServiceCollection services)
    {
        services.Swap<IDeliverySender>(_sender);
        services.Swap<IDeliveryLog>(_log);
    }

    private IRetrySchedule Schedule => Factory.Services.GetRequiredService<RetryScheduleProvider>().Current;

    private static string RedeliverUrl(string webhookId, string deliveryId) => $"/api/webhooks/{webhookId}/deliveries/{deliveryId}/redeliver";

    private static DeliveryDetailView DetailOf(string kind, string label)
    {
        var detail = Golden.Load("webhooks/delivery-detail.json").Deserialize<DeliveryDetailView>(JsonSerializerOptions.Web)!;
        return detail with { Status = new StatusView(kind, label) };
    }

    private async Task<(HttpClient Client, string WebhookId, string DeliveryId)> SeedAsync(
        DeliveryStatus status, Action<Webhook>? editWebhook = null)
    {
        var email = await TestUsers.ApprovedAsync($"redeliver-{Guid.NewGuid():N}@example.test");
        var webhookId = await Kit.SeedWebhookAsync(email, editWebhook);
        var deliveryId = await Kit.SeedDeliveryAsync(webhookId, d => d.Status = status);
        return (ClientFor(email), webhookId, deliveryId);
    }

    [Test]
    public async Task Redeliver_WhenFailed_ShouldSendAgainAsARedelivery()
    {
        var (client, webhookId, deliveryId) = await SeedAsync(DeliveryStatus.Failed);
        _log.Detail = DetailOf("delivered", "Delivered");

        var response = await client.PostAsync(RedeliverUrl(webhookId, deliveryId), null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        _sender.Calls.Where(c => c.DeliveryId == deliveryId).ShouldHaveSingleItem().IsRedelivery.ShouldBeTrue();
        _log.DetailCalls.ShouldContain((webhookId, deliveryId));
        var body = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        ContractShape.AssertMatches(body, "webhooks/delivery-detail.json");
        body["status"]!["kind"]!.GetValue<string>().ShouldBe("delivered");
    }

    [Test]
    public async Task Redeliver_WhenTheReceiverFailsAgain_ShouldReplyWithTheFailedDetail()
    {
        var (client, webhookId, deliveryId) = await SeedAsync(DeliveryStatus.Failed);
        _sender.Script(new AttemptResult(false, 502, null, 90));
        _log.Detail = DetailOf("failed", "Failed");

        var response = await client.PostAsync(RedeliverUrl(webhookId, deliveryId), null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        body["status"]!["kind"]!.GetValue<string>().ShouldBe("failed");
        _sender.Calls.Count(c => c.DeliveryId == deliveryId).ShouldBe(1);
    }

    [Test]
    public async Task Redeliver_WhenRetrying_ShouldDropTheScheduledTry()
    {
        var (client, webhookId, deliveryId) = await SeedAsync(DeliveryStatus.Retrying);
        await Schedule.ScheduleAsync(deliveryId, Clock.GetUtcNow().AddHours(1));
        _log.Detail = DetailOf("delivered", "Delivered");

        var response = await client.PostAsync(RedeliverUrl(webhookId, deliveryId), null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await Schedule.RemoveAsync(deliveryId)).ShouldBeFalse("the try is no longer waiting");
        _sender.Calls.Count(c => c.DeliveryId == deliveryId).ShouldBe(1);
    }

    [Test]
    public async Task Redeliver_WhenTheWebhookIsTurnedOff_ShouldStillSend()
    {
        var (client, webhookId, deliveryId) = await SeedAsync(DeliveryStatus.Failed, w =>
        {
            w.Active = false;
            w.TurnedOffAt = Clock.GetUtcNow();
        });
        _log.Detail = DetailOf("delivered", "Delivered");

        var response = await client.PostAsync(RedeliverUrl(webhookId, deliveryId), null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        _sender.Calls.Count(c => c.DeliveryId == deliveryId).ShouldBe(1);
    }

    [Test]
    public async Task Redeliver_WhenSkipped_ShouldBe409()
    {
        var (client, webhookId, deliveryId) = await SeedAsync(DeliveryStatus.Skipped);

        var response = await client.PostAsync(RedeliverUrl(webhookId, deliveryId), null);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("A skipped delivery has nothing to send.");
        _sender.Calls.ShouldNotContain(c => c.DeliveryId == deliveryId);
    }

    [Test]
    public async Task Redeliver_WhenSomeoneElsesWebhook_ShouldBe404()
    {
        var (_, webhookId, deliveryId) = await SeedAsync(DeliveryStatus.Failed);
        var other = ClientFor(await TestUsers.ApprovedAsync($"redeliver-other-{Guid.NewGuid():N}@example.test"));

        var response = await other.PostAsync(RedeliverUrl(webhookId, deliveryId), null);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        _sender.Calls.ShouldNotContain(c => c.DeliveryId == deliveryId);
    }

    [Test]
    public async Task Redeliver_WhenTheDeliveryBelongsToAnotherWebhook_ShouldBe404()
    {
        var email = await TestUsers.ApprovedAsync($"redeliver-two-{Guid.NewGuid():N}@example.test");
        var first = await Kit.SeedWebhookAsync(email);
        var second = await Kit.SeedWebhookAsync(email);
        var deliveryId = await Kit.SeedDeliveryAsync(first, d => d.Status = DeliveryStatus.Failed);

        var response = await ClientFor(email).PostAsync(RedeliverUrl(second, deliveryId), null);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        _sender.Calls.ShouldNotContain(c => c.DeliveryId == deliveryId);
    }
}
