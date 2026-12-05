using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Tests.Webhooks;

[TestFixture]
public class WebhookKitTests : WebhooksFixture
{
    [Test]
    public async Task SeedWebhook_WhenRead_ShouldRoundTripEveryField()
    {
        var email = await TestUsers.ApprovedAsync("kit-owner@example.test");
        var id = await Kit.SeedWebhookAsync(email, w =>
        {
            w.Scope = WebhookScope.Server;
            w.Name = "Everything";
            w.Url = "http://hooks.example.test/in";
            w.Events = "recording.uploaded";
            w.IncludeText = true;
            w.Active = false;
            w.TurnedOffAt = new DateTimeOffset(2026, 12, 5, 10, 0, 0, TimeSpan.Zero);
            w.TurnedOffReason = "Too many failures";
            w.ConsecutiveFailures = 10;
            w.FailingSince = new DateTimeOffset(2026, 12, 4, 9, 0, 0, TimeSpan.Zero);
            w.OldSecretProtected = "old";
            w.OldSecretUntil = new DateTimeOffset(2026, 12, 6, 9, 0, 0, TimeSpan.Zero);
            w.DeletedAt = new DateTimeOffset(2026, 12, 7, 9, 0, 0, TimeSpan.Zero);
        });

        var read = await Kit.WebhookAsync(id);

        read.Scope.ShouldBe(WebhookScope.Server);
        read.Name.ShouldBe("Everything");
        read.Url.ShouldBe("http://hooks.example.test/in");
        read.Events.ShouldBe("recording.uploaded");
        read.IncludeText.ShouldBeTrue();
        read.Active.ShouldBeFalse();
        read.TurnedOffAt.ShouldBe(new DateTimeOffset(2026, 12, 5, 10, 0, 0, TimeSpan.Zero));
        read.TurnedOffReason.ShouldBe("Too many failures");
        read.ConsecutiveFailures.ShouldBe(10);
        read.FailingSince.ShouldBe(new DateTimeOffset(2026, 12, 4, 9, 0, 0, TimeSpan.Zero));
        read.OldSecretProtected.ShouldBe("old");
        read.OldSecretUntil.ShouldBe(new DateTimeOffset(2026, 12, 6, 9, 0, 0, TimeSpan.Zero));
        read.DeletedAt.ShouldBe(new DateTimeOffset(2026, 12, 7, 9, 0, 0, TimeSpan.Zero));
        read.CreatedAt.ShouldBe(Clock.GetUtcNow());
        read.SecretHint.ShouldBe(WebhookKit.SECRET[^4..]);
        using var scope = Factory.Services.CreateScope();
        var protector = scope.ServiceProvider.GetRequiredService<IDataProtectionProvider>().CreateProtector(Webhook.SECRET_PURPOSE);
        protector.Unprotect(read.SecretProtected).ShouldBe(WebhookKit.SECRET);
    }

    [Test]
    public async Task SeedWebhook_WhenNoEdit_ShouldUseTheDocumentedDefaults()
    {
        var email = await TestUsers.ApprovedAsync("kit-defaults@example.test");
        var read = await Kit.WebhookAsync(await Kit.SeedWebhookAsync(email));

        read.Id.ShouldStartWith("wh_");
        read.Scope.ShouldBe(WebhookScope.User);
        read.Active.ShouldBeTrue();
        read.Url.ShouldBe("https://receiver.example.test/hook");
        read.Events.ShouldBe("recording.uploaded,transcript.ready,recording.deleted");
    }

    [Test]
    public async Task SeedDelivery_WhenAttemptsAdded_ShouldListThemInOrder()
    {
        var email = await TestUsers.ApprovedAsync("kit-attempts@example.test");
        var webhookId = await Kit.SeedWebhookAsync(email);
        var deliveryId = await Kit.SeedDeliveryAsync(webhookId, d => d.Tries = 3);
        await Kit.SeedAttemptAsync(deliveryId, a => a.Number = 3);
        await Kit.SeedAttemptAsync(deliveryId, a => a.Number = 1);
        await Kit.SeedAttemptAsync(deliveryId, a =>
        {
            a.Number = 2;
            a.StatusCode = null;
            a.Error = "timeout";
        });

        var attempts = await Kit.AttemptsAsync(deliveryId);
        var deliveries = await Kit.DeliveriesAsync(webhookId);

        attempts.Select(a => a.Number).ShouldBe([1, 2, 3]);
        attempts[1].Error.ShouldBe("timeout");
        attempts[0].DurationMs.ShouldBe(142);
        deliveries.Count.ShouldBe(1);
        deliveries[0].Id.ShouldStartWith("msg_");
        deliveries[0].Status.ShouldBe(DeliveryStatus.Delivered);
        deliveries[0].EventType.ShouldBe("transcript.ready");
        deliveries[0].Body.ShouldBe("{}");
    }

    [Test]
    public async Task SetAndSendToWebhooks_WhenChanged_ShouldShowInTheNextRead()
    {
        var email = await TestUsers.ApprovedAsync("kit-set@example.test");
        var id = await Kit.SeedWebhookAsync(email);
        await Kit.SetAsync(id, w => w.Name = "Renamed");
        var recordingId = await CreateAsync(ClientFor(email), NewRequest("kit-set-1"));
        await Kit.SetSendToWebhooksAsync(recordingId, false);

        (await Kit.WebhookAsync(id)).Name.ShouldBe("Renamed");
        (await ClientFor(email).GetAsync($"/api/recordings/{recordingId}")).EnsureSuccessStatusCode();
    }

    [Test]
    public async Task Eventually_WhenNeverTrue_ShouldFailNamingWhatItWaitedFor()
    {
        var failure = await Should.ThrowAsync<TimeoutException>(() => Kit.EventuallyAsync(() => Task.FromResult(false), "a delivery that never comes"));

        failure.Message.ShouldContain("a delivery that never comes");
    }

    [Test]
    public void NewIds_WhenMade_ShouldMatchTheirFormats()
    {
        var webhooks = Enumerable.Range(0, 200).Select(_ => WebhookIds.NewWebhook()).ToList();
        var deliveries = Enumerable.Range(0, 200).Select(_ => WebhookIds.NewDelivery()).ToList();

        webhooks.ShouldAllBe(id => System.Text.RegularExpressions.Regex.IsMatch(id, "^wh_[0-9A-Za-z]{6}$"));
        deliveries.ShouldAllBe(id => System.Text.RegularExpressions.Regex.IsMatch(id, "^msg_[0-9A-Za-z]{16}$"));
        webhooks.Distinct().Count().ShouldBe(200);
        deliveries.Distinct().Count().ShouldBe(200);
    }
}
