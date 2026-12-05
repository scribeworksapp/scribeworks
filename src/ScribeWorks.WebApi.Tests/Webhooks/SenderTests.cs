using System.Net;
using System.Text;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// One signed try of a delivery (H6 and H7). The outcome is a fake, so these tests look at the request the receiver got, the
// attempt row, the delivery's Last* fields and the call to the outcome. The retry and turn-off rules are another task's.
[TestFixture]
public class SenderTests : WebhooksFixture
{
    private const string BODY = "{\"type\":\"transcript.ready\",\"id\":\"evt_1\"}";

    private readonly FakeDeliveryOutcome _outcome = new();

    // Server webhooks go through the other named client, so it gets a receiver of its own to tell the two apart.
    private readonly WebhookReceiver _serverReceiver = new();

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new()
    {
        [WebhookHttp.PERSONAL_CLIENT] = Receiver,
        [WebhookHttp.SERVER_CLIENT] = _serverReceiver,
    };

    protected override void Swap(IServiceCollection services)
    {
        services.WithoutWebhookOutlet();
        services.Swap<IDeliveryOutcome>(_outcome);
    }

    [Test]
    public async Task Send_WhenReceiverSays200_ShouldCarryEveryHeaderAndAValidSignature()
    {
        var url = "https://ok.example.test/hook";
        var (webhook, delivery) = await SeedAsync("sender-ok", url);
        Receiver.Reply(url, HttpStatusCode.OK, "thanks");

        var result = await SendAsync(delivery, isRedelivery: false);

        result.Delivered.ShouldBeTrue();
        result.StatusCode.ShouldBe(200);
        result.Error.ShouldBeNull();
        var request = Receiver.Requests.Single(r => r.Url == url);
        request.Method.ShouldBe("POST");
        request.Body.ShouldBe(BODY);
        request.Headers["content-type"].ShouldBe("application/json");
        request.Headers["user-agent"].ShouldBe("ScribeWorks-Webhooks/1.0");
        request.Headers["webhook-id"].ShouldBe(delivery);
        request.Headers["scribeworks-event"].ShouldBe("transcript.ready");
        request.Headers["scribeworks-attempt"].ShouldBe("1");
        var timestamp = long.Parse(request.Headers["webhook-timestamp"]);
        timestamp.ShouldBe(Clock.GetUtcNow().ToUnixTimeSeconds());
        var key = Convert.FromBase64String(WebhookKit.SECRET["whsec_".Length..]);
        request.Headers["webhook-signature"].ShouldBe(Factory.Services.GetRequiredService<IWebhookSigner>().Sign(delivery, timestamp, BODY, [key]));
        request.Headers["webhook-signature"].ShouldStartWith("v1,");

        var attempt = (await Kit.AttemptsAsync(delivery)).ShouldHaveSingleItem();
        attempt.Number.ShouldBe(1);
        attempt.Url.ShouldBe(url);
        attempt.StatusCode.ShouldBe(200);
        attempt.Error.ShouldBeNull();
        attempt.ResponseBody.ShouldBe("thanks");
        attempt.IsRedelivery.ShouldBeFalse();
        attempt.RequestHeaders.ShouldContain("webhook-id: " + delivery);
        attempt.RequestHeaders.ShouldContain("scribeworks-attempt: 1");
        var row = (await Kit.DeliveriesAsync(webhook)).Single();
        row.Tries.ShouldBe(1);
        row.LastStatusCode.ShouldBe(200);
        row.LastError.ShouldBeNull();
        row.LastTryAt.ShouldBe(Clock.GetUtcNow());
        _outcome.Calls.ShouldContain(c => c.DeliveryId == delivery && c.Result.Delivered && !c.IsRedelivery);
    }

    [Test]
    public async Task Send_WhenReceiverSays502_ShouldRecordTheResponseAndReportAFailedTry()
    {
        var url = "https://bad-gateway.example.test/hook";
        var (webhook, delivery) = await SeedAsync("sender-502", url);
        Receiver.Reply(url, HttpStatusCode.BadGateway, "upstream down");

        var result = await SendAsync(delivery, isRedelivery: false);

        result.Delivered.ShouldBeFalse();
        result.StatusCode.ShouldBe(502);
        var attempt = (await Kit.AttemptsAsync(delivery)).ShouldHaveSingleItem();
        attempt.StatusCode.ShouldBe(502);
        attempt.ResponseBody.ShouldBe("upstream down");
        attempt.ResponseHeaders!.ShouldContain("content-type: text/plain");
        var row = (await Kit.DeliveriesAsync(webhook)).Single();
        row.Tries.ShouldBe(1);
        row.LastStatusCode.ShouldBe(502);
        _outcome.Calls.ShouldContain(c => c.DeliveryId == delivery && !c.Result.Delivered && c.Result.StatusCode == 502);
    }

    [Test]
    public async Task Send_WhenReceiverTimesOut_ShouldRecordTimeout()
    {
        var url = "https://slow.example.test/hook";
        var (webhook, delivery) = await SeedAsync("sender-timeout", url);
        Receiver.Fail(url, new TaskCanceledException("The request timed out.", new TimeoutException()));

        var result = await SendAsync(delivery, isRedelivery: false);

        result.Delivered.ShouldBeFalse();
        result.StatusCode.ShouldBeNull();
        result.Error.ShouldBe("timeout");
        var attempt = (await Kit.AttemptsAsync(delivery)).ShouldHaveSingleItem();
        attempt.Error.ShouldBe("timeout");
        attempt.StatusCode.ShouldBeNull();
        (await Kit.DeliveriesAsync(webhook)).Single().LastError.ShouldBe("timeout");
        _outcome.Calls.ShouldContain(c => c.DeliveryId == delivery && c.Result.Error == "timeout");
    }

    [Test]
    public async Task Send_WhenConnectionFails_ShouldRecordItAsAFailedTry()
    {
        var url = "https://down.example.test/hook";
        var (_, delivery) = await SeedAsync("sender-down", url);
        Receiver.Fail(url, new HttpRequestException("connection failed"));

        var result = await SendAsync(delivery, isRedelivery: false);

        result.Delivered.ShouldBeFalse();
        result.Error.ShouldBe("connection failed");
        (await Kit.AttemptsAsync(delivery)).ShouldHaveSingleItem().Error.ShouldBe("connection failed");
    }

    [Test]
    public async Task Send_WhenResponseIsLarge_ShouldKeepTheFirst4Kb()
    {
        var url = "https://large.example.test/hook";
        var (_, delivery) = await SeedAsync("sender-large", url);
        Receiver.Reply(url, HttpStatusCode.OK, new string('x', 10_000) + "END");

        await SendAsync(delivery, isRedelivery: false);

        var kept = (await Kit.AttemptsAsync(delivery)).ShouldHaveSingleItem().ResponseBody!;
        Encoding.UTF8.GetByteCount(kept).ShouldBe(4096);
        kept.ShouldNotContain("END");
    }

    [Test]
    public async Task Send_WhenPersonalAddressTurnsPrivate_ShouldNotMakeARequest()
    {
        var url = "https://turns-private.example.test/hook";
        var (webhook, delivery) = await SeedAsync("sender-private", url);
        Hosts.Map("turns-private.example.test", "10.0.0.5");

        var result = await SendAsync(delivery, isRedelivery: false);

        result.Delivered.ShouldBeFalse();
        result.Error.ShouldBe("private address");
        result.StatusCode.ShouldBeNull();
        Receiver.Requests.ShouldNotContain(r => r.Url == url);
        var attempt = (await Kit.AttemptsAsync(delivery)).ShouldHaveSingleItem();
        attempt.Error.ShouldBe("private address");
        attempt.Url.ShouldBe(url);
        (await Kit.DeliveriesAsync(webhook)).Single().Tries.ShouldBe(1);
        _outcome.Calls.ShouldContain(c => c.DeliveryId == delivery && c.Result.Error == "private address");
    }

    [Test]
    public async Task Send_WhenRedelivered_ShouldKeepTheWebhookIdHeaderAndSignAgain()
    {
        var url = "https://redeliver.example.test/hook";
        var (_, delivery) = await SeedAsync("sender-redeliver", url);
        await SendAsync(delivery, isRedelivery: false);
        Clock.Advance(TimeSpan.FromMinutes(5));

        await SendAsync(delivery, isRedelivery: true);

        var requests = Receiver.Requests.Where(r => r.Url == url).ToList();
        requests.Count.ShouldBe(2);
        requests[1].Headers["webhook-id"].ShouldBe(requests[0].Headers["webhook-id"]);
        requests[1].Headers["webhook-timestamp"].ShouldNotBe(requests[0].Headers["webhook-timestamp"]);
        requests[1].Headers["webhook-signature"].ShouldNotBe(requests[0].Headers["webhook-signature"]);
        requests[1].Headers["scribeworks-attempt"].ShouldBe("2");
        var timestamp = long.Parse(requests[1].Headers["webhook-timestamp"]);
        var key = Convert.FromBase64String(WebhookKit.SECRET["whsec_".Length..]);
        requests[1].Headers["webhook-signature"].ShouldBe(Factory.Services.GetRequiredService<IWebhookSigner>().Sign(delivery, timestamp, BODY, [key]));
        var attempts = await Kit.AttemptsAsync(delivery);
        attempts.Select(a => a.Number).ShouldBe([1, 2]);
        attempts.Select(a => a.IsRedelivery).ShouldBe([false, true]);
        _outcome.Calls.Last(c => c.DeliveryId == delivery).IsRedelivery.ShouldBeTrue();
    }

    [Test]
    public async Task Send_WhenRecordingWasOptedOutSinceTheFirstTry_ShouldBecomeSkippedAndSendNothing()
    {
        var url = "https://optout.example.test/hook";
        var email = await TestUsers.ApprovedAsync("sender-optout@example.test");
        var recording = await CreateAsync(ClientFor(email), NewRequest("sender-optout"));
        var webhook = await Kit.SeedWebhookAsync(email, w => w.Url = url);
        var delivery = await Kit.SeedDeliveryAsync(webhook, d =>
        {
            d.Body = BODY;
            d.RecordingId = recording;
            d.Status = DeliveryStatus.Retrying;
            d.Tries = 1;
        });
        await Kit.SetSendToWebhooksAsync(recording, false);

        var result = await SendAsync(delivery, isRedelivery: false);

        result.Delivered.ShouldBeFalse();
        Receiver.Requests.ShouldNotContain(r => r.Url == url);
        var row = (await Kit.DeliveriesAsync(webhook)).Single();
        row.Status.ShouldBe(DeliveryStatus.Skipped);
        row.SkipReason.ShouldBe("opted out");
        row.Body.ShouldBeNull();
        row.Tries.ShouldBe(1);
        (await Kit.AttemptsAsync(delivery)).ShouldBeEmpty();
        _outcome.Calls.ShouldNotContain(c => c.DeliveryId == delivery);
    }

    [Test]
    public async Task Send_WhenServerWebhook_ShouldUseTheUnrestrictedClient()
    {
        var url = "http://10.1.2.3/hook";
        var admin = await TestUsers.AdminAsync();
        var webhook = await Kit.SeedWebhookAsync(admin, w =>
        {
            w.Scope = WebhookScope.Server;
            w.Url = url;
        });
        var delivery = await Kit.SeedDeliveryAsync(webhook, d =>
        {
            d.Body = BODY;
            d.Status = DeliveryStatus.Sending;
            d.Tries = 0;
        });
        Hosts.Map("10.1.2.3", "10.1.2.3");

        var result = await SendAsync(delivery, isRedelivery: false);

        result.Delivered.ShouldBeTrue();
        _serverReceiver.Requests.ShouldContain(r => r.Url == url);
        Receiver.Requests.ShouldNotContain(r => r.Url == url);
    }

    [Test]
    public async Task Send_WhenTestDelivery_ShouldNameTheChosenEventInTheHeader()
    {
        var url = "https://test-event.example.test/hook";
        var email = await TestUsers.ApprovedAsync("sender-test-event@example.test");
        var webhook = await Kit.SeedWebhookAsync(email, w => w.Url = url);
        var delivery = await Kit.SeedDeliveryAsync(webhook, d =>
        {
            d.EventType = "webhook.test";
            d.IsTest = true;
            d.RecordingId = null;
            d.Body = "{\"type\":\"recording.uploaded\",\"test\":true}";
            d.Status = DeliveryStatus.Sending;
            d.Tries = 0;
        });

        await SendAsync(delivery, isRedelivery: false);

        Receiver.Requests.Single(r => r.Url == url).Headers["scribeworks-event"].ShouldBe(EventTypes.RECORDING_UPLOADED);
    }

    private async Task<(string Webhook, string Delivery)> SeedAsync(string name, string url)
    {
        var email = await TestUsers.ApprovedAsync($"{name}@example.test");
        var webhook = await Kit.SeedWebhookAsync(email, w => w.Url = url);
        var delivery = await Kit.SeedDeliveryAsync(webhook, d =>
        {
            d.Body = BODY;
            d.Status = DeliveryStatus.Sending;
            d.Tries = 0;
        });
        return (webhook, delivery);
    }

    private async Task<AttemptResult> SendAsync(string deliveryId, bool isRedelivery)
    {
        using var scope = Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<IDeliverySender>().SendAsync(deliveryId, isRedelivery, CancellationToken.None);
    }
}
