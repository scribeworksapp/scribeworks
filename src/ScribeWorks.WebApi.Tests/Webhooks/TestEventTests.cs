using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// Send test event (H3, H6): a delivery row for a made-up recording, sent once, with a plain reply. The sender and the builder
// are fakes, so these tests look at the row, the call to the sender and the reply.
[TestFixture]
public class TestEventTests : WebhooksFixture
{
    private const string BODY = "{\"type\":\"transcript.ready\",\"test\":true}";

    private readonly FakeDeliverySender _sender = new();

    private readonly FakePayloadBuilder _payloads = new();

    protected override void Swap(IServiceCollection services)
    {
        services.Swap<IDeliverySender>(_sender);
        services.Swap<IPayloadBuilder>(_payloads);
    }

    private async Task<(HttpClient Client, string WebhookId)> SeedAsync()
    {
        var email = await TestUsers.ApprovedAsync($"test-event-{Guid.NewGuid():N}@example.test");
        return (ClientFor(email), await Kit.SeedWebhookAsync(email));
    }

    private static Task<HttpResponseMessage> TestAsync(HttpClient client, string webhookId, string eventType)
        => client.PostAsJsonAsync($"/api/webhooks/{webhookId}/test", new { @event = eventType });

    [Test]
    public async Task Test_WhenDelivered_ShouldMatchGoldenAndLogATestDeliveryHoldingTheBuildersBody()
    {
        var (client, webhookId) = await SeedAsync();
        _payloads.SetBody("transcript.ready", BODY);
        _sender.Script(new AttemptResult(true, 200, null, 142));

        var response = await TestAsync(client, webhookId, "transcript.ready");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        ContractShape.AssertMatches(body, "webhooks/test-result.json");
        body["delivered"]!.GetValue<bool>().ShouldBeTrue();
        body["statusLabel"]!.GetValue<string>().ShouldBe("Delivered · 200 in 142 ms");
        var delivery = (await Kit.DeliveriesAsync(webhookId)).ShouldHaveSingleItem();
        delivery.Id.ShouldBe(body["deliveryId"]!.GetValue<string>());
        delivery.IsTest.ShouldBeTrue();
        delivery.EventType.ShouldBe("webhook.test");
        delivery.RecordingTitle.ShouldBe("Test recording");
        delivery.RecordingId.ShouldBeNull();
        delivery.Body.ShouldBe(BODY);
        _payloads.Tests.ShouldContain(("transcript.ready", webhookId));
        _sender.Calls.Where(c => c.DeliveryId == delivery.Id).ShouldHaveSingleItem().IsRedelivery.ShouldBeFalse();
    }

    [Test]
    public async Task Test_WhenReceiverSays404_ShouldMatchTheFailedGoldenWithAHint()
    {
        var (client, webhookId) = await SeedAsync();
        _sender.Script(new AttemptResult(false, 404, null, 88));

        var response = await TestAsync(client, webhookId, "recording.uploaded");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = (await response.Content.ReadFromJsonAsync<JsonNode>())!;
        ContractShape.AssertMatches(body, "webhooks/test-result-failed.json");
        body["delivered"]!.GetValue<bool>().ShouldBeFalse();
        body["statusLabel"]!.GetValue<string>().ShouldBe("Failed · 404 in 88 ms");
        body["hint"]!.GetValue<string>().ShouldBe("The receiver says the URL doesn't exist. Check for a missing slash at the end.");
    }

    [Test]
    public async Task Test_WhenTheReceiverTimesOut_ShouldSayItDidNotAnswer()
    {
        var (client, webhookId) = await SeedAsync();
        _sender.Script(new AttemptResult(false, null, "timeout", 10000));

        var body = (await (await TestAsync(client, webhookId, "transcript.ready")).Content.ReadFromJsonAsync<JsonNode>())!;

        body["statusLabel"]!.GetValue<string>().ShouldBe("Failed · timeout in 10.0 s");
        body["hint"]!.GetValue<string>().ShouldContain("didn't answer");
    }

    [Test]
    public async Task Test_WhenReceiverSays502_ShouldNameTheStatusInTheHint()
    {
        var (client, webhookId) = await SeedAsync();
        _sender.Script(new AttemptResult(false, 502, null, 2100));

        var body = (await (await TestAsync(client, webhookId, "transcript.ready")).Content.ReadFromJsonAsync<JsonNode>())!;

        body["statusLabel"]!.GetValue<string>().ShouldBe("Failed · 502 in 2.1 s");
        body["hint"]!.GetValue<string>().ShouldBe("The receiver answered 502 Bad Gateway. Check the address, and that the receiver is running.");
    }

    [Test]
    public async Task Test_WhenUnknownEvent_ShouldBe400()
    {
        var (client, webhookId) = await SeedAsync();

        var response = await TestAsync(client, webhookId, "webhook.test");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonNode>())!["error"]!.GetValue<string>().ShouldBe("That isn't an event ScribeWorks sends.");
        (await Kit.DeliveriesAsync(webhookId)).ShouldBeEmpty();
    }

    [Test]
    public async Task Test_WhenSomeoneElsesWebhook_ShouldBe404()
    {
        var (_, webhookId) = await SeedAsync();
        var other = ClientFor(await TestUsers.ApprovedAsync($"test-event-other-{Guid.NewGuid():N}@example.test"));

        (await TestAsync(other, webhookId, "transcript.ready")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
