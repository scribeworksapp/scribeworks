using System.Buffers.Text;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Web;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// The webhooks box of a recording page and the switch that goes with it (H5).
[TestFixture]
public class RecordingWebhooksTests : WebhooksFixture
{
    // The recordings these tests create must not write deliveries behind their back: the tests seed the ones they read.
    protected override void Swap(IServiceCollection services) => services.WithoutWebhookOutlet();

    [Test]
    public async Task View_WhenNoDeliveries_ShouldHaveNoRows()
    {
        var id = await CreateAsync(Client, NewRequest("rw-none"));
        await Kit.SeedWebhookAsync(ADMIN_EMAIL);

        var webhooks = (await PageOf(Client, id))["webhooks"]!;

        webhooks["sendToWebhooks"]!.GetValue<bool>().ShouldBeTrue();
        webhooks["rows"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task View_WhenDelivered_ShouldMatchGoldenWithPersonalThenServer()
    {
        var id = await CreateAsync(Client, NewRequest("rw-delivered"));
        var server = await Kit.SeedWebhookAsync(ADMIN_EMAIL, ServerWebhook);
        var zebra = await Kit.SeedWebhookAsync(ADMIN_EMAIL, w => w.Name = "Zebra");
        var notion = await Kit.SeedWebhookAsync(ADMIN_EMAIL, w => w.Name = "Notion meeting notes");
        var gone = await Kit.SeedWebhookAsync(ADMIN_EMAIL, w => DeleteNamed(w, "Gone"));
        var other = await Kit.SeedWebhookAsync(ADMIN_EMAIL, w => w.Name = "Never saw it");
        var otherRecording = await CreateAsync(Client, NewRequest("rw-delivered-other"));
        var moment = new DateTimeOffset(2026, 12, 5, 10, 54, 10, TimeSpan.Zero);

        // The older failure of Notion is replaced by its newer delivery; the test delivery is not counted.
        await Kit.SeedDeliveryAsync(notion, d => Seed(d, id, moment.AddMinutes(-5), DeliveryStatus.Failed, null, "timeout"));
        await Kit.SeedDeliveryAsync(notion, d => Seed(d, id, moment, DeliveryStatus.Delivered, 200, null));
        await Kit.SeedDeliveryAsync(notion, d => SeedTest(d, id, moment.AddMinutes(9)));
        await Kit.SeedDeliveryAsync(server, d => Seed(d, id, moment, DeliveryStatus.Skipped, null, null));
        await Kit.SeedDeliveryAsync(zebra, d => Seed(d, id, moment, DeliveryStatus.Retrying, 503, null));
        await Kit.SeedDeliveryAsync(gone, d => Seed(d, id, moment, DeliveryStatus.Delivered, 200, null));
        await Kit.SeedDeliveryAsync(other, d => Seed(d, otherRecording, moment, DeliveryStatus.Delivered, 200, null));

        var webhooks = (await PageOf(Client, id))["webhooks"]!;

        ContractShape.AssertMatches(webhooks, "webhooks/recording-webhooks.json");
        var rows = webhooks["rows"]!.AsArray();
        rows.Select(r => r!["name"]!.GetValue<string>()).ShouldBe(["Notion meeting notes", "Zebra", "Company archive"]);
        rows.Select(r => r!["isServer"]!.GetValue<bool>()).ShouldBe([false, false, true]);
        rows[0]!["webhookId"]!.GetValue<string>().ShouldBe(notion);
        rows[0]!["lastLabel"]!.GetValue<string>().ShouldBe("200 · 5 Dec 2026, 10:54:10 UTC");
        rows[0]!["deliveriesUrl"]!.GetValue<string>().ShouldBe($"/settings/webhooks/{notion}/deliveries?recording={id}");
        rows[1]!["lastLabel"]!.GetValue<string>().ShouldBe("503 · 5 Dec 2026, 10:54:10 UTC");
        rows[2]!["lastLabel"]!.GetValue<string>().ShouldBe("Skipped");
        rows[2]!["deliveriesUrl"]!.GetValue<string>().ShouldBe($"/settings/webhooks/{server}/deliveries?recording={id}");
    }

    [Test]
    public async Task View_WhenMemberAndServerWebhook_ShouldHaveNoDeliveriesUrl()
    {
        var member = await TestUsers.ApprovedAsync("rw-member@example.test");
        using var memberClient = ClientFor(member);
        var id = await CreateAsync(memberClient, NewRequest("rw-member"));
        var server = await Kit.SeedWebhookAsync(ADMIN_EMAIL, ServerWebhook);
        var mine = await Kit.SeedWebhookAsync(member, w => w.Name = "Mine");
        await Kit.SeedDeliveryAsync(server, d => Seed(d, id, Clock.GetUtcNow(), DeliveryStatus.Delivered, 200, null));
        await Kit.SeedDeliveryAsync(mine, d => Seed(d, id, Clock.GetUtcNow(), DeliveryStatus.Delivered, 200, null));

        var rows = (await PageOf(memberClient, id))["webhooks"]!["rows"]!.AsArray();

        rows.Select(r => r!["name"]!.GetValue<string>()).ShouldBe(["Mine", "Company archive"]);
        rows[0]!["deliveriesUrl"].ShouldNotBeNull();
        rows[1]!["deliveriesUrl"].ShouldBeNull();
    }

    [Test]
    public async Task Set_WhenMine_ShouldStoreAndReturnTheBlock()
    {
        var id = await CreateAsync(Client, NewRequest("rw-set"));

        var off = await Client.PutAsJsonAsync($"/api/recordings/{id}/webhooks", new { send = false });

        off.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await JsonOf(off);
        ContractShape.AssertMatches(body, "webhooks/recording-webhooks.json");
        body!["sendToWebhooks"]!.GetValue<bool>().ShouldBeFalse();
        (await PageOf(Client, id))["webhooks"]!["sendToWebhooks"]!.GetValue<bool>().ShouldBeFalse();

        var on = await Client.PutAsJsonAsync($"/api/recordings/{id}/webhooks", new { send = true });

        (await JsonOf(on))!["sendToWebhooks"]!.GetValue<bool>().ShouldBeTrue();
        (await PageOf(Client, id))["webhooks"]!["sendToWebhooks"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task Set_WhenSomeoneElsesRecording_ShouldBe404()
    {
        var id = await CreateAsync(Client, NewRequest("rw-others"));
        using var other = ClientFor(await TestUsers.ApprovedAsync("rw-other@example.test"));

        var response = await other.PutAsJsonAsync($"/api/recordings/{id}/webhooks", new { send = false });

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await PageOf(Client, id))["webhooks"]!["sendToWebhooks"]!.GetValue<bool>().ShouldBeTrue();
        (await Client.PutAsJsonAsync($"/api/recordings/{Guid.NewGuid()}/webhooks", new { send = false })).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Set_WhenCalledFromAPhone_ShouldWork()
    {
        var person = await TestUsers.ApprovedAsync("rw-phone@example.test");
        using var personClient = ClientFor(person);
        var id = await CreateAsync(personClient, NewRequest("rw-phone"));
        using var phone = await PhoneAsync(personClient);

        var response = await phone.PutAsJsonAsync($"/api/recordings/{id}/webhooks", new { send = false });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await JsonOf(response))!["sendToWebhooks"]!.GetValue<bool>().ShouldBeFalse();
        (await PageOf(personClient, id))["webhooks"]!["sendToWebhooks"]!.GetValue<bool>().ShouldBeFalse();
    }

    private static void ServerWebhook(Webhook webhook)
    {
        webhook.Scope = WebhookScope.Server;
        webhook.Name = "Company archive";
    }

    private void DeleteNamed(Webhook webhook, string name)
    {
        webhook.Name = name;
        webhook.DeletedAt = Clock.GetUtcNow();
    }

    private static void SeedTest(WebhookDelivery delivery, Guid recordingId, DateTimeOffset at)
    {
        Seed(delivery, recordingId, at, DeliveryStatus.Failed, 500, null);
        delivery.IsTest = true;
    }

    private static void Seed(WebhookDelivery delivery, Guid recordingId, DateTimeOffset at, DeliveryStatus status, int? code, string? error)
    {
        delivery.RecordingId = recordingId;
        delivery.CreatedAt = at;
        delivery.LastTryAt = status == DeliveryStatus.Skipped ? null : at;
        delivery.Status = status;
        delivery.LastStatusCode = code;
        delivery.LastError = error;
    }

    private static async Task<JsonNode> PageOf(HttpClient client, Guid id)
    {
        var response = await client.GetAsync($"/api/recordings/{id}");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await JsonOf(response))!;
    }

    // Signs a phone in as the person through the public handoff and returns a client carrying its bearer.
    private async Task<HttpClient> PhoneAsync(HttpClient person)
    {
        var verifier = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));
        var challenge = Base64Url.EncodeToString(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
        var mint = await person.PostAsJsonAsync("/api/auth/device-sessions/codes", new { challenge, state = "Zm9vYmFyYmF6cXV4", deviceName = "Pixel 9" });
        mint.StatusCode.ShouldBe(HttpStatusCode.OK);
        var url = new Uri((await JsonOf(mint))!["openAppUrl"]!.GetValue<string>());
        var code = HttpUtility.ParseQueryString(url.Query)["code"];
        var exchange = await AnonymousClient.PostAsJsonAsync("/api/auth/device-sessions/exchange", new { code, verifier });
        exchange.StatusCode.ShouldBe(HttpStatusCode.Created);
        var phone = Factory.CreateClient();
        phone.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", (await JsonOf(exchange))!["secret"]!.GetValue<string>());
        return phone;
    }
}
