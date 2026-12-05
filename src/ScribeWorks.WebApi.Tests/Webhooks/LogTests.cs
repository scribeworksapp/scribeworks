using System.Net;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// The delivery log of one webhook (W10) and one delivery in it (W11), seeded with the Kit.
[TestFixture]
public class LogTests : WebhooksFixture
{
    private const string FAILING_BANNER_TEXT = "ScribeWorks retries after 1 minute, 1 hour and 6 hours. If 10 deliveries in a row fail, it turns this webhook off and tells you.";

    [Test]
    public async Task Page_WhenMixedStatuses_ShouldMatchGoldenAndCountEachKind()
    {
        var (owner, webhook) = await FailingWebhookAsync("log-mixed@example.test");
        var recording = await CreateAsync(ClientFor(owner), NewRequest("log-mixed"));
        var retrying = await Kit.SeedDeliveryAsync(webhook, d => Seed(d, DeliveryStatus.Retrying, 2, recording, at: 5, next: new DateTimeOffset(2026, 1, 2, 17, 39, 0, TimeSpan.Zero)));
        await Kit.SeedAttemptAsync(retrying, a =>
        {
            a.StatusCode = 502;
            a.DurationMs = 400;
        });
        await Kit.SeedDeliveryAsync(webhook, d => Seed(d, DeliveryStatus.Delivered, 1, recording, at: 4));
        await Kit.SeedDeliveryAsync(webhook, d =>
        {
            Seed(d, DeliveryStatus.Skipped, 0, recording, at: 3);
            d.SkipReason = "opted out";
            d.Body = null;
        });
        await Kit.SeedDeliveryAsync(webhook, d =>
        {
            Seed(d, DeliveryStatus.Failed, 4, recording, at: 2);
            d.LastError = "timeout";
            d.LastDurationMs = 10_000;
        });
        await Kit.SeedDeliveryAsync(webhook, d =>
        {
            Seed(d, DeliveryStatus.Delivered, 1, null, at: 1);
            d.IsTest = true;
            d.EventType = "webhook.test";
        });
        await Kit.SeedDeliveryAsync(webhook, d => Seed(d, DeliveryStatus.Sending, 1, recording, at: 0));

        // Twenty more, older than the six, so the first page is full and has a next (the golden has one).
        for (var i = 0; i < 20; i++)
        {
            await Kit.SeedDeliveryAsync(webhook, d => Seed(d, DeliveryStatus.Delivered, 1, recording, at: 10 + i));
        }

        var response = await ClientFor(owner).GetAsync($"/api/webhooks/{webhook}/deliveries");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = (await JsonOf(response))!;
        ContractShape.AssertMatches(body, "webhooks/deliveries-page.json");
        body["counts"]!["all"]!.GetValue<int>().ShouldBe(26);
        body["counts"]!["failed"]!.GetValue<int>().ShouldBe(1);
        body["counts"]!["retrying"]!.GetValue<int>().ShouldBe(1);
        body["counts"]!["skipped"]!.GetValue<int>().ShouldBe(1);
        body["webhook"]!["deliveriesCount"]!.GetValue<int>().ShouldBe(26);
        body["shownLabel"]!.GetValue<string>().ShouldBe("Showing 25 of 26");
        body["retentionLabel"]!.GetValue<string>().ShouldBe("Deliveries are kept for 30 days");
        body["next"]!.GetValue<string>().ShouldNotBeEmpty();
        Labels(body, "status", "label").ShouldBe(
            ["Sending", "Test · delivered", "Failed", "Skipped · opted out", "Delivered", "Retrying at 17:39 UTC"]);
        Labels(body, "triesLabel").ShouldBe(["1", "1", "4 of 4", "0", "1", "2 of 4"]);
        Labels(body, "httpLabel").ShouldBe(["–", "200", "timeout", "–", "200", "502"]);
        Labels(body, "canRedeliver").ShouldBe(["false", "true", "true", "false", "true", "true"]);
        body["events"]!.AsArray().Select(e => e!.GetValue<string>()).ToList()
            .ShouldBe(["transcript.ready", "webhook.test"]);
    }

    [Test]
    public async Task Page_WhenFilteredByFailedOrEventOrRecording_ShouldNarrowTheRows()
    {
        var owner = await TestUsers.ApprovedAsync("log-filter@example.test");
        var webhook = await Kit.SeedWebhookAsync(owner);
        var first = await CreateAsync(ClientFor(owner), NewRequest("log-filter-1"));
        var second = await CreateAsync(ClientFor(owner), NewRequest("log-filter-2"));
        var failedUploaded = await Kit.SeedDeliveryAsync(webhook, d =>
        {
            Seed(d, DeliveryStatus.Failed, 4, first, at: 3);
            d.EventType = "recording.uploaded";
        });
        await Kit.SeedDeliveryAsync(webhook, d => Seed(d, DeliveryStatus.Failed, 4, second, at: 2));
        await Kit.SeedDeliveryAsync(webhook, d => Seed(d, DeliveryStatus.Delivered, 1, first, at: 1));
        var client = ClientFor(owner);

        var failed = await JsonOf(await client.GetAsync($"/api/webhooks/{webhook}/deliveries?filter=failed"));
        var byEvent = await JsonOf(await client.GetAsync($"/api/webhooks/{webhook}/deliveries?event=recording.uploaded"));
        var byRecording = await JsonOf(await client.GetAsync($"/api/webhooks/{webhook}/deliveries?recording={first}"));
        var unknown = await client.GetAsync($"/api/webhooks/{webhook}/deliveries?filter=bogus");

        failed!["rows"]!.AsArray().Count.ShouldBe(2);
        failed["counts"]!["all"]!.GetValue<int>().ShouldBe(3);
        failed["shownLabel"]!.GetValue<string>().ShouldBe("Showing 2 of 2");
        byEvent!["rows"]!.AsArray().Select(r => r!["id"]!.GetValue<string>()).ToList().ShouldBe([failedUploaded]);
        byRecording!["rows"]!.AsArray().Count.ShouldBe(2);
        byRecording["counts"]!["all"]!.GetValue<int>().ShouldBe(2);
        byRecording["counts"]!["failed"]!.GetValue<int>().ShouldBe(1);
        unknown.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Page_WhenMoreThan25_ShouldPageWithNext()
    {
        var owner = await TestUsers.ApprovedAsync("log-paging@example.test");
        var webhook = await Kit.SeedWebhookAsync(owner);
        var ids = new List<string>();
        for (var i = 0; i < 30; i++)
        {
            ids.Add(await Kit.SeedDeliveryAsync(webhook, d => Seed(d, DeliveryStatus.Delivered, 1, null, at: i)));
        }
        var client = ClientFor(owner);

        var one = (await JsonOf(await client.GetAsync($"/api/webhooks/{webhook}/deliveries")))!;
        var next = one["next"]!.GetValue<string>();
        var two = (await JsonOf(await client.GetAsync($"/api/webhooks/{webhook}/deliveries?after={Uri.EscapeDataString(next)}")))!;
        var bad = await client.GetAsync($"/api/webhooks/{webhook}/deliveries?after=not-a-cursor");

        one["rows"]!.AsArray().Count.ShouldBe(25);
        one["shownLabel"]!.GetValue<string>().ShouldBe("Showing 25 of 30");
        two["rows"]!.AsArray().Count.ShouldBe(5);
        two["shownLabel"]!.GetValue<string>().ShouldBe("Showing 30 of 30");
        two["next"].ShouldBeNull();
        var seen = one["rows"]!.AsArray().Concat(two["rows"]!.AsArray()).Select(r => r!["id"]!.GetValue<string>()).ToList();
        seen.ShouldBe(ids);
        bad.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Page_WhenFailing_ShouldCarryTheBannerAndOfferRetryNow()
    {
        var (owner, webhook) = await FailingWebhookAsync("log-banner@example.test");
        var delivery = await Kit.SeedDeliveryAsync(webhook, d => Seed(d, DeliveryStatus.Retrying, 3, null, at: 3, next: Clock.GetUtcNow().AddHours(1)));
        for (var number = 1; number <= 3; number++)
        {
            await Kit.SeedAttemptAsync(delivery, a =>
            {
                a.Number = number;
                a.StatusCode = 502;
                a.At = Clock.GetUtcNow().AddMinutes(number - 10);
            });
        }
        var older = await Kit.SeedDeliveryAsync(webhook, d => Seed(d, DeliveryStatus.Delivered, 1, null, at: 5));
        await Kit.SeedAttemptAsync(older, a => a.At = Clock.GetUtcNow().AddMinutes(-60));

        var banner = (await JsonOf(await ClientFor(owner).GetAsync($"/api/webhooks/{webhook}/deliveries")))!["banner"]!;

        banner["title"]!.GetValue<string>().ShouldBe("The last 3 tries got 502 Bad Gateway");
        banner["text"]!.GetValue<string>().ShouldBe(FAILING_BANNER_TEXT);
        banner["canRetryNow"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task Page_WhenTurnedOffOrHealthy_ShouldHaveTheTurnedOffNoteOrNoBanner()
    {
        var owner = await TestUsers.ApprovedAsync("log-off@example.test");
        var healthy = await Kit.SeedWebhookAsync(owner);
        var off = await Kit.SeedWebhookAsync(owner, w =>
        {
            w.Name = "Legal hold export";
            w.TurnedOffAt = new DateTimeOffset(2026, 1, 2, 3, 0, 0, TimeSpan.Zero);
            w.TurnedOffReason = "connection timed out";
        });
        await Kit.SeedDeliveryAsync(off, d => Seed(d, DeliveryStatus.Retrying, 2, null, at: 1, next: Clock.GetUtcNow().AddHours(1)));
        var client = ClientFor(owner);

        var healthyPage = (await JsonOf(await client.GetAsync($"/api/webhooks/{healthy}/deliveries")))!;
        var offPage = (await JsonOf(await client.GetAsync($"/api/webhooks/{off}/deliveries")))!;

        healthyPage["banner"].ShouldBeNull();
        offPage["banner"]!["title"]!.GetValue<string>().ShouldBe("Legal hold export was turned off");
        offPage["banner"]!["text"]!.GetValue<string>().ShouldBe(
            "10 deliveries in a row failed (connection timed out), so it stopped on 2 Jan 2026, 03:00:00 UTC. Events since then were not kept for it.");
        offPage["banner"]!["canRetryNow"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task Log_WhenTurnedOffAndOwner_ShouldOfferTurnOn()
    {
        var (owner, failing) = await FailingWebhookAsync("log-turnon@example.test");
        var off = await Kit.SeedWebhookAsync(owner, w => w.TurnedOffAt = new DateTimeOffset(2026, 1, 2, 3, 0, 0, TimeSpan.Zero));
        var client = ClientFor(owner);

        var offBanner = (await JsonOf(await client.GetAsync($"/api/webhooks/{off}/deliveries")))!["banner"]!;
        var failingBanner = (await JsonOf(await client.GetAsync($"/api/webhooks/{failing}/deliveries")))!["banner"]!;

        offBanner["canTurnOn"]!.GetValue<bool>().ShouldBeTrue();
        failingBanner["canTurnOn"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task Log_WhenServerWebhookTurnedOffAndMember_ShouldNotOfferTurnOn()
    {
        var admin = await TestUsers.AdminAsync();
        var member = await TestUsers.ApprovedAsync("log-turnon-member@example.test");
        var server = await Kit.SeedWebhookAsync(admin, w =>
        {
            w.Scope = WebhookScope.Server;
            w.TurnedOffAt = new DateTimeOffset(2026, 1, 2, 3, 0, 0, TimeSpan.Zero);
        });

        var asAdmin = (await JsonOf(await ClientFor(admin).GetAsync($"/api/webhooks/{server}/deliveries")))!;
        var asMember = await ClientFor(member).GetAsync($"/api/webhooks/{server}/deliveries");

        asAdmin["banner"]!["canTurnOn"]!.GetValue<bool>().ShouldBeTrue();
        asMember.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Page_WhenSomeoneElsesWebhook_ShouldBe404()
    {
        var owner = await TestUsers.ApprovedAsync("log-owner@example.test");
        var other = await TestUsers.ApprovedAsync("log-other@example.test");
        var webhook = await Kit.SeedWebhookAsync(owner);
        var delivery = await Kit.SeedDeliveryAsync(webhook);

        (await ClientFor(other).GetAsync($"/api/webhooks/{webhook}/deliveries")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ClientFor(other).GetAsync($"/api/webhooks/{webhook}/deliveries/{delivery}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ClientFor(owner).GetAsync($"/api/webhooks/{webhook}/deliveries/msg_0000000000000000")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Detail_WhenTwoTries_ShouldMatchGoldenAndHighlightTheSignature()
    {
        var owner = await TestUsers.ApprovedAsync("log-detail@example.test");
        var webhook = await Kit.SeedWebhookAsync(owner);
        var recording = await CreateAsync(ClientFor(owner), NewRequest("log-detail"));
        var delivery = await Kit.SeedDeliveryAsync(webhook, d =>
        {
            Seed(d, DeliveryStatus.Delivered, 2, recording, at: 1);
            d.Body = "{\"type\":\"transcript.ready\",\"recording\":{\"title\":\"It's here\"}}";
        });
        await Kit.SeedAttemptAsync(delivery, a =>
        {
            a.Number = 1;
            a.StatusCode = null;
            a.Error = "timeout";
            a.DurationMs = 10_000;
            a.RequestHeaders = "content-type: application/json\nwebhook-id: msg_1\nwebhook-signature: v1,abc=";
        });
        await Kit.SeedAttemptAsync(delivery, a =>
        {
            a.Number = 2;
            a.At = Clock.GetUtcNow().AddMinutes(1);
            a.RequestHeaders = "content-type: application/json\nwebhook-signature: v1,other=";
            a.ResponseHeaders = "content-type: application/json";
            a.ResponseBody = "{ \"status\": \"success\" }";
        });

        var response = await ClientFor(owner).GetAsync($"/api/webhooks/{webhook}/deliveries/{delivery}");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = (await JsonOf(response))!;
        ContractShape.AssertMatches(body, "webhooks/delivery-detail.json");
        body["triesLabel"]!.GetValue<string>().ShouldBe("2 of 4");
        body["status"]!["label"]!.GetValue<string>().ShouldBe("Delivered");
        body["method"]!.GetValue<string>().ShouldBe("POST");
        body["recordingUrl"]!.GetValue<string>().ShouldEndWith($"/recordings/{recording}");
        body["body"]!.GetValue<string>().ShouldBe("{\n  \"type\": \"transcript.ready\",\n  \"recording\": {\n    \"title\": \"It's here\"\n  }\n}");
        var headers = body["requestHeaders"]!.AsArray();
        headers.Select(h => h!["name"]!.GetValue<string>()).ToList().ShouldBe(["content-type", "webhook-id", "webhook-signature"]);
        headers.Select(h => h!["highlight"]!.GetValue<bool>()).ToList().ShouldBe([false, false, true]);
        headers[2]!["value"]!.GetValue<string>().ShouldBe("v1,abc=");
        var tries = body["tries"]!.AsArray();
        tries[0]!["note"]!.GetValue<string>().ShouldBe("No answer within 10 seconds. Next try in 1 minute.");
        tries[0]!["httpLabel"]!.GetValue<string>().ShouldBe("timeout");
        tries[0]!["durationLabel"]!.GetValue<string>().ShouldBe("10.0 s");
        tries[1]!["note"]!.GetValue<string>().ShouldBe("OK. Done.");
        tries[1]!["httpLabel"]!.GetValue<string>().ShouldBe("200");
    }

    [Test]
    public async Task Detail_WhenTheWebhookUrlChangedSince_ShouldShowWhereItWasSent()
    {
        var owner = await TestUsers.ApprovedAsync("log-moved@example.test");
        var webhook = await Kit.SeedWebhookAsync(owner);
        var delivery = await Kit.SeedDeliveryAsync(webhook, d => Seed(d, DeliveryStatus.Failed, 1, null, at: 1));
        await Kit.SeedAttemptAsync(delivery, a =>
        {
            a.Url = "https://old.example.test/in";
            a.StatusCode = 503;
        });
        await Kit.SetAsync(webhook, w => w.Url = "https://new.example.test/in");

        var body = (await JsonOf(await ClientFor(owner).GetAsync($"/api/webhooks/{webhook}/deliveries/{delivery}")))!;

        body["url"]!.GetValue<string>().ShouldBe("https://old.example.test/in");
        body["tries"]![0]!["note"]!.GetValue<string>().ShouldBe("Service Unavailable. Next try in 1 minute.");
    }

    [Test]
    public async Task Detail_WhenSkipped_ShouldMatchTheSkippedGolden()
    {
        var owner = await TestUsers.ApprovedAsync("log-skipped@example.test");
        var webhook = await Kit.SeedWebhookAsync(owner, w => w.FailingSince = Clock.GetUtcNow());
        var recording = await CreateAsync(ClientFor(owner), NewRequest("log-skipped"));
        var delivery = await Kit.SeedDeliveryAsync(webhook, d =>
        {
            Seed(d, DeliveryStatus.Skipped, 0, recording, at: 1);
            d.SkipReason = "opted out";
            d.Body = null;
        });

        var body = (await JsonOf(await ClientFor(owner).GetAsync($"/api/webhooks/{webhook}/deliveries/{delivery}")))!;

        ContractShape.AssertMatches(body, "webhooks/delivery-detail-skipped.json");
        body["body"].ShouldBeNull();
        body["tries"]!.AsArray().ShouldBeEmpty();
        body["requestHeaders"]!.AsArray().ShouldBeEmpty();
        body["canRedeliver"]!.GetValue<bool>().ShouldBeFalse();
        body["status"]!["label"]!.GetValue<string>().ShouldBe("Skipped · opted out");
        body["triesLabel"]!.GetValue<string>().ShouldBe("0");
        body["url"]!.GetValue<string>().ShouldBe(WebhookKit.DEFAULT_URL);
    }

    private async Task<(string Owner, string Webhook)> FailingWebhookAsync(string email)
    {
        var owner = await TestUsers.ApprovedAsync(email);
        var webhook = await Kit.SeedWebhookAsync(owner, w =>
        {
            w.Name = "My n8n flow";
            w.FailingSince = Clock.GetUtcNow();
        });
        return (owner, webhook);
    }

    // The row's time is "at" minutes before now, so a bigger number is an older delivery.
    private void Seed(WebhookDelivery d, DeliveryStatus status, int tries, Guid? recording, int at, DateTimeOffset? next = null)
    {
        d.Status = status;
        d.Tries = tries;
        d.RecordingId = recording;
        d.CreatedAt = Clock.GetUtcNow().AddMinutes(-at);
        d.NextTryAt = next;
        d.LastStatusCode = status is DeliveryStatus.Delivered ? 200 : null;
        d.LastDurationMs = status is DeliveryStatus.Delivered ? 284 : null;
        if (status == DeliveryStatus.Retrying)
        {
            d.LastStatusCode = 502;
            d.LastDurationMs = 400;
        }
    }

    // One field of the first six rows, in the order the page gave them (the first row is the newest).
    private static List<string> Labels(JsonNode page, string field, string? inner = null)
        => page["rows"]!.AsArray()
            .Take(6)
            .Select(row => inner == null ? row![field]!.ToString() : row![field]![inner]!.ToString())
            .ToList();
}
