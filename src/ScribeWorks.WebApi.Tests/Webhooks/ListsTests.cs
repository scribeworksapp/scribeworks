using System.Net;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// The three lists (W6, W7, P10): your webhooks, the server's webhooks and the summary.
[TestFixture]
public class ListsTests : WebhooksFixture
{
    private static readonly DateTimeOffset Moment = new(2026, 12, 5, 10, 38, 41, TimeSpan.Zero);

    [Test]
    public async Task Mine_WhenIHaveWebhooks_ShouldMatchGoldenAndLeaveOutOthers()
    {
        var me = await TestUsers.ApprovedAsync("lists-mine@example.test");
        var other = await TestUsers.ApprovedAsync("lists-mine-other@example.test");
        var quiet = await Kit.SeedWebhookAsync(me, w =>
        {
            w.Name = "Notion";
            w.CreatedAt = Clock.GetUtcNow();
        });
        var failing = await Kit.SeedWebhookAsync(me, w =>
        {
            w.Name = "My n8n flow";
            w.Url = "https://n8n.example.test/webhook/scribe";
            w.FailingSince = Moment;
            w.CreatedAt = Clock.GetUtcNow().AddMinutes(1);
        });
        await Kit.SeedDeliveryAsync(failing, d =>
        {
            d.Status = DeliveryStatus.Retrying;
            d.LastStatusCode = 502;
            d.LastTryAt = Moment;
        });
        await Kit.SeedWebhookAsync(other, w => w.Name = "Not mine");

        var body = await JsonOf(await ClientFor(me).GetAsync("/api/webhooks"));

        ContractShape.AssertMatches(body, "webhooks/webhooks-page.json");
        var rows = body!["rows"]!.AsArray();
        rows.Select(r => r!["id"]!.GetValue<string>()).ShouldBe([failing, quiet]);
        rows[0]!["name"]!.GetValue<string>().ShouldBe("My n8n flow");
        rows[0]!["urlLabel"]!.GetValue<string>().ShouldBe("n8n.example.test/webhook/scribe");
        rows[0]!["eventsLabel"]!.GetValue<string>().ShouldBe("recording.uploaded +2");
        rows[0]!["status"]!["kind"]!.GetValue<string>().ShouldBe("failing");
        rows[0]!["lastDeliveryLabel"]!.GetValue<string>().ShouldBe("502 · 5 Dec 2026, 10:38:41 UTC");
        rows[1]!["lastDeliveryLabel"].ShouldBeNull();
    }

    [Test]
    public async Task Mine_WhenNone_ShouldMatchTheEmptyGolden()
    {
        var me = await TestUsers.ApprovedAsync("lists-none@example.test");

        var body = await JsonOf(await ClientFor(me).GetAsync("/api/webhooks"));

        ContractShape.AssertMatches(body, "webhooks/webhooks-page-empty.json");
        body!["rows"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task Mine_WhenServerWebhooksExist_ShouldShowNameAndHostOnly()
    {
        var admin = await TestUsers.AdminAsync();
        var me = await TestUsers.ApprovedAsync("lists-server-note@example.test");
        await Kit.SeedWebhookAsync(admin, w =>
        {
            w.Scope = WebhookScope.Server;
            w.Name = "Company archive";
            w.Url = "http://archive.example.test:8080/private/path?token=abc";
            w.IncludeText = true;
        });
        await Kit.SeedWebhookAsync(admin, w =>
        {
            w.Scope = WebhookScope.Server;
            w.Name = "Switched off archive";
            w.Active = false;
        });
        await Kit.SeedWebhookAsync(admin, w =>
        {
            w.Scope = WebhookScope.Server;
            w.Name = "Turned off archive";
            w.TurnedOffAt = Moment;
        });

        var body = await JsonOf(await ClientFor(me).GetAsync("/api/webhooks"));

        var note = body!["serverWebhooks"]!.AsArray().Single(n => n!["name"]!.GetValue<string>() == "Company archive")!;
        note["host"]!.GetValue<string>().ShouldBe("archive.example.test:8080");
        note["eventsLabel"]!.GetValue<string>().ShouldBe("recording.uploaded +2");
        note["contentLabel"]!.GetValue<string>().ShouldBe("With the text");
        note["addedBy"]!.GetValue<string>().ShouldNotBeNullOrEmpty();
        note.ToJsonString().ShouldNotContain("private");
        note.ToJsonString().ShouldNotContain("token");
        var names = body["serverWebhooks"]!.AsArray().Select(n => n!["name"]!.GetValue<string>()).ToList();
        names.ShouldNotContain("Switched off archive");
        names.ShouldNotContain("Turned off archive");
    }

    [Test]
    public async Task Mine_WhenAWebhookIsDeleted_ShouldLeaveItOut()
    {
        var me = await TestUsers.ApprovedAsync("lists-deleted@example.test");
        await Kit.SeedWebhookAsync(me, w => w.DeletedAt = Moment);
        var kept = await Kit.SeedWebhookAsync(me);

        var body = await JsonOf(await ClientFor(me).GetAsync("/api/webhooks"));

        body!["rows"]!.AsArray().Select(r => r!["id"]!.GetValue<string>()).ShouldBe([kept]);
    }

    [Test]
    public async Task Mine_WhenTheNewestDeliveryWasSkipped_ShouldSaySkipped()
    {
        var me = await TestUsers.ApprovedAsync("lists-skipped@example.test");
        var id = await Kit.SeedWebhookAsync(me);
        await Kit.SeedDeliveryAsync(id, d => d.CreatedAt = Moment);
        await Kit.SeedDeliveryAsync(id, d =>
        {
            d.Status = DeliveryStatus.Skipped;
            d.Body = null;
            d.CreatedAt = Moment.AddMinutes(5);
        });

        var body = await JsonOf(await ClientFor(me).GetAsync("/api/webhooks"));

        body!["rows"]![0]!["lastDeliveryLabel"]!.GetValue<string>().ShouldBe("Skipped");
    }

    [Test]
    public async Task Server_WhenOneIsTurnedOff_ShouldCarryItsNote()
    {
        var admin = await TestUsers.AdminAsync();
        var id = await Kit.SeedWebhookAsync(admin, w =>
        {
            w.Scope = WebhookScope.Server;
            w.Name = "Legal hold export";
            w.Url = "http://10.0.4.12:8080/ingest";
            w.TurnedOffAt = new DateTimeOffset(2026, 12, 3, 16, 32, 0, TimeSpan.Zero);
            w.TurnedOffReason = "timeout";
            w.ConsecutiveFailures = 10;
        });
        await Kit.SeedDeliveryAsync(id, d =>
        {
            d.Status = DeliveryStatus.Failed;
            d.LastError = "timeout";
            d.LastTryAt = new DateTimeOffset(2026, 12, 3, 16, 32, 0, TimeSpan.Zero);
        });
        await Kit.SeedWebhookAsync(admin, w =>
        {
            w.Scope = WebhookScope.Server;
            w.Name = "Fine";
        });

        var body = await JsonOf(await Client.GetAsync("/api/server-webhooks"));

        ContractShape.AssertMatches(body, "webhooks/server-webhooks-page.json");
        var notes = body!["turnedOff"]!.AsArray().Where(n => n!["webhookId"]!.GetValue<string>() == id).ToList();
        notes.Count.ShouldBe(1);
        notes[0]!["title"]!.GetValue<string>().ShouldBe("Legal hold export was turned off");
        notes[0]!["text"]!.GetValue<string>().ShouldBe(
            "10 deliveries in a row failed (timeout), so it stopped on 3 Dec 2026, 16:32:00 UTC. Events since then were not kept for it.");
        var row = body["rows"]!.AsArray().Single(r => r!["id"]!.GetValue<string>() == id)!;
        row["status"]!["kind"]!.GetValue<string>().ShouldBe("turnedOff");
        row["urlLabel"]!.GetValue<string>().ShouldBe("10.0.4.12:8080/ingest");
        row["lastDeliveryLabel"]!.GetValue<string>().ShouldBe("timeout · 3 Dec 2026, 16:32:00 UTC");
        row["contentLabel"]!.GetValue<string>().ShouldBe("IDs and a link");
        body["turnedOff"]!.AsArray().Count.ShouldBe(body["rows"]!.AsArray().Count(r => r!["status"]!["kind"]!.GetValue<string>() == "turnedOff"));
    }

    [Test]
    public async Task Server_WhenApprovedPeopleExist_ShouldCountThem()
    {
        await TestUsers.ApprovedAsync("lists-people@example.test");

        var body = await JsonOf(await Client.GetAsync("/api/server-webhooks"));

        body!["peopleLabel"]!.GetValue<string>().ShouldEndWith(" people");
    }

    [Test]
    public async Task Server_WhenNotAdmin_ShouldBe403()
    {
        var me = await TestUsers.ApprovedAsync("lists-server-member@example.test");

        (await ClientFor(me).GetAsync("/api/server-webhooks")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Summary_WhenOneOfMineIsFailing_ShouldCountIt()
    {
        var me = await TestUsers.ApprovedAsync("lists-summary@example.test");
        var admin = await TestUsers.AdminAsync();
        var before = (await SummaryOf(ClientFor(me)))["serverCount"]!.GetValue<int>();
        await Kit.SeedWebhookAsync(me);
        await Kit.SeedWebhookAsync(me, w => w.FailingSince = Moment);
        await Kit.SeedWebhookAsync(me, w => w.Active = false);
        await Kit.SeedWebhookAsync(me, w => w.TurnedOffAt = Moment);
        await Kit.SeedWebhookAsync(me, w => w.DeletedAt = Moment);
        await Kit.SeedWebhookAsync(admin, w => w.Scope = WebhookScope.Server);

        var body = await SummaryOf(ClientFor(me));

        ContractShape.AssertMatches(body, "webhooks/summary.json");
        body["mineOn"]!.GetValue<int>().ShouldBe(2);
        body["mineFailing"]!.GetValue<int>().ShouldBe(1);
        body["serverCount"]!.GetValue<int>().ShouldBe(before + 1);
    }

    [Test]
    public async Task Summary_WhenNoPublicUrlIsSet_ShouldUseTheRequestsOrigin()
    {
        var body = await SummaryOf(Client);

        body["settingsUrl"]!.GetValue<string>().ShouldBe("http://localhost/settings/webhooks");
    }

    [Test]
    public async Task Mine_WhenNoPublicUrlIsSet_ShouldNameTheRequestsHost()
    {
        var body = await JsonOf(await Client.GetAsync("/api/webhooks"));

        body!["serverName"]!.GetValue<string>().ShouldBe("localhost");
    }

    private static async Task<JsonNode> SummaryOf(HttpClient client)
        => (await JsonOf(await client.GetAsync("/api/webhooks/summary")))!;

    // A server with a public address set.
    [TestFixture]
    public class WithPublicUrl : WebhooksFixture
    {
        protected override Dictionary<string, string?> ExtraConfig => new() { ["SCRIBEWORKS_PUBLIC_URL"] = "https://scribe.example.test/" };

        [Test]
        public async Task Summary_WhenPublicUrlIsSet_ShouldUseIt()
        {
            var body = await JsonOf(await Client.GetAsync("/api/webhooks/summary"));

            body!["settingsUrl"]!.GetValue<string>().ShouldBe("https://scribe.example.test/settings/webhooks");
        }

        [Test]
        public async Task Mine_WhenPublicUrlIsSet_ShouldNameItsHost()
        {
            var body = await JsonOf(await Client.GetAsync("/api/webhooks"));

            body!["serverName"]!.GetValue<string>().ShouldBe("scribe.example.test");
        }
    }
}
