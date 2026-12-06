using System.Net;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// The notice left when a webhook is turned off, and the banner API that lists it and marks it seen (S10, H5).
[TestFixture]
public class NotifyTests : WebhooksFixture
{
    private async Task TurnOffAsync(string webhookId)
    {
        var webhook = await Kit.WebhookAsync(webhookId);
        using var scope = Factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<IWebhookNotifier>().TurnedOffAsync(webhook);
    }

    private async Task<string> TurnedOffWebhookAsync(string email, string name = "Legal hold export")
    {
        var id = await Kit.SeedWebhookAsync(email, w =>
        {
            w.Name = name;
            w.Url = "https://hooks.example.test/legal";
            w.TurnedOffAt = Clock.GetUtcNow();
            w.TurnedOffReason = "timeout";
        });
        await TurnOffAsync(id);
        return id;
    }

    [Test]
    public async Task TurnedOff_WhenCalled_ShouldLeaveANoticeForTheOwner()
    {
        var owner = await TestUsers.ApprovedAsync("notify-owner@example.test");
        var other = await TestUsers.ApprovedAsync("notify-other@example.test");

        var id = await TurnedOffWebhookAsync(owner);

        var notice = (await Kit.NoticesAsync(owner)).Single();
        notice.WebhookId.ShouldBe(id);
        notice.Title.ShouldBe("A webhook was turned off: Legal hold export");
        notice.Text.ShouldBe("10 deliveries in a row failed (timeout). Nothing more will be sent to hooks.example.test until you turn it on again.");
        notice.Text.ShouldNotContain("email");
        notice.SeenAt.ShouldBeNull();
        (await Kit.NoticesAsync(other)).ShouldBeEmpty();
    }

    [Test]
    public async Task Notices_WhenUnseen_ShouldMatchGolden()
    {
        var owner = await TestUsers.ApprovedAsync("notify-golden@example.test");
        var older = await TurnedOffWebhookAsync(owner, "Older one");
        Clock.Advance(TimeSpan.FromMinutes(1));
        var newer = await TurnedOffWebhookAsync(owner, "Newer one");

        var body = await JsonOf(await ClientFor(owner).GetAsync("/api/webhooks/notices"));

        ContractShape.AssertMatches(body, "webhooks/notices.json");
        var notices = body!["notices"]!.AsArray();
        notices.Select(n => n!["title"]!.GetValue<string>())
            .ShouldBe(["A webhook was turned off: Newer one", "A webhook was turned off: Older one"]);
        notices[0]!["logUrl"]!.GetValue<string>().ShouldBe($"/settings/webhooks/{newer}/deliveries");
        notices[1]!["logUrl"]!.GetValue<string>().ShouldBe($"/settings/webhooks/{older}/deliveries");
    }

    [Test]
    public async Task Notices_WhenSeen_ShouldBeEmpty()
    {
        var owner = await TestUsers.ApprovedAsync("notify-seen@example.test");
        await TurnedOffWebhookAsync(owner);
        var client = ClientFor(owner);
        var id = (await JsonOf(await client.GetAsync("/api/webhooks/notices")))!["notices"]![0]!["id"]!.GetValue<string>();

        (await client.PostAsync($"/api/webhooks/notices/{id}/seen", null)).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var body = await JsonOf(await client.GetAsync("/api/webhooks/notices"));
        ContractShape.AssertMatches(body, "webhooks/notices-empty.json");
        body!["notices"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task Seen_WhenSomeoneElsesNotice_ShouldBe404()
    {
        var owner = await TestUsers.ApprovedAsync("notify-mine@example.test");
        var other = await TestUsers.ApprovedAsync("notify-theirs@example.test");
        await TurnedOffWebhookAsync(owner);
        var id = (await JsonOf(await ClientFor(owner).GetAsync("/api/webhooks/notices")))!["notices"]![0]!["id"]!.GetValue<string>();

        (await ClientFor(other).PostAsync($"/api/webhooks/notices/{id}/seen", null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);

        (await Kit.NoticesAsync(owner)).Single().SeenAt.ShouldBeNull();
    }
}
