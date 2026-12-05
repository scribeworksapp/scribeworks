using System.Diagnostics;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// Seeds and reads webhook data for tests, through a DI scope of the test host. It is the only test code allowed to touch
// the database (contract H2); everything else goes through the public API.
public sealed class WebhookKit(IServiceProvider services, TimeProvider clock)
{
    // The signing secret every seeded webhook has unless a test changes it.
    public const string SECRET = "whsec_dGVzdC1zZWNyZXQtZm9yLXdlYmhvb2tz";

    public const string DEFAULT_URL = "https://receiver.example.test/hook";

    private static readonly TimeSpan EVENTUALLY_LIMIT = TimeSpan.FromSeconds(5);

    // The events that can be picked today: the other three have nothing raising them yet.
    private static readonly string[] AVAILABLE_EVENTS =
        [EventTypes.RECORDING_UPLOADED, EventTypes.TRANSCRIPT_READY, EventTypes.RECORDING_DELETED];

    public async Task<string> SeedWebhookAsync(string ownerEmail, Action<Webhook>? edit = null)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var owner = await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Email == ownerEmail)
            ?? throw new InvalidOperationException($"No user {ownerEmail}: set the person up with TestUsers first.");
        var protector = scope.ServiceProvider.GetRequiredService<IDataProtectionProvider>().CreateProtector(Webhook.SECRET_PURPOSE);
        var webhook = new Webhook
        {
            Id = WebhookIds.NewWebhook(),
            Scope = WebhookScope.User,
            OwnerId = owner.Id,
            Name = "My webhook",
            Url = DEFAULT_URL,
            Events = string.Join(',', AVAILABLE_EVENTS),
            IncludeText = false,
            Active = true,
            SecretProtected = protector.Protect(SECRET),
            SecretHint = SECRET[^4..],
            CreatedAt = clock.GetUtcNow(),
        };
        edit?.Invoke(webhook);
        db.Webhooks.Add(webhook);
        await db.SaveChangesAsync();
        return webhook.Id;
    }

    public async Task<string> SeedDeliveryAsync(string webhookId, Action<WebhookDelivery>? edit = null)
    {
        var delivery = new WebhookDelivery
        {
            Id = WebhookIds.NewDelivery(),
            WebhookId = webhookId,
            EventId = "evt_" + Guid.NewGuid().ToString("N")[..17].ToUpperInvariant(),
            EventType = EventTypes.TRANSCRIPT_READY,
            RecordingTitle = "Plaud · 5 Dec 07:15",
            OwnerName = "Test",
            Body = "{}",
            Status = DeliveryStatus.Delivered,
            Tries = 1,
            CreatedAt = clock.GetUtcNow(),
        };
        edit?.Invoke(delivery);
        await WriteAsync(db => db.WebhookDeliveries.Add(delivery));
        return delivery.Id;
    }

    public Task SeedAttemptAsync(string deliveryId, Action<WebhookAttempt>? edit = null)
    {
        var attempt = new WebhookAttempt
        {
            Id = Guid.NewGuid(),
            DeliveryId = deliveryId,
            Number = 1,
            At = clock.GetUtcNow(),
            Url = DEFAULT_URL,
            StatusCode = 200,
            DurationMs = 142,
            RequestHeaders = "content-type: application/json",
        };
        edit?.Invoke(attempt);
        return WriteAsync(db => db.WebhookAttempts.Add(attempt));
    }

    public async Task SetAsync(string webhookId, Action<Webhook> edit)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        edit(await db.Webhooks.SingleAsync(w => w.Id == webhookId));
        await db.SaveChangesAsync();
    }

    public async Task SetSendToWebhooksAsync(Guid recordingId, bool value)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.Recordings.SingleAsync(r => r.Id == recordingId)).SendToWebhooks = value;
        await db.SaveChangesAsync();
    }

    public Task<Webhook> WebhookAsync(string id) => ReadAsync(db => db.Webhooks.AsNoTracking().SingleAsync(w => w.Id == id));

    // Newest first, as the log shows them.
    public Task<List<WebhookDelivery>> DeliveriesAsync(string webhookId)
        => ReadAsync(async db => (await db.WebhookDeliveries.AsNoTracking().Where(d => d.WebhookId == webhookId).ToListAsync())
            .OrderByDescending(d => d.CreatedAt).ThenBy(d => d.Id, StringComparer.Ordinal).ToList());

    // In try order.
    public Task<List<WebhookAttempt>> AttemptsAsync(string deliveryId)
        => ReadAsync(db => db.WebhookAttempts.AsNoTracking().Where(a => a.DeliveryId == deliveryId).OrderBy(a => a.Number).ToListAsync());

    public Task<List<WebhookNotice>> NoticesAsync(string email)
        => ReadAsync(async db => (await (
            from notice in db.WebhookNotices.AsNoTracking()
            join user in db.Users.AsNoTracking() on notice.UserId equals user.Id
            where user.Email == email
            select notice).ToListAsync()).OrderBy(n => n.CreatedAt).ToList());

    // Polls for up to 5 seconds of real time, then fails naming what it waited for.
    // Real time on purpose (a Stopwatch): the fake clock only moves when a test advances it. An instance method so tests
    // read as Kit.EventuallyAsync, as the contract names it.
#pragma warning disable S2325
    public async Task EventuallyAsync(Func<Task<bool>> condition, string what)
#pragma warning restore S2325
    {
        var started = Stopwatch.GetTimestamp();
        while (!await condition())
        {
            if (Stopwatch.GetElapsedTime(started) >= EVENTUALLY_LIMIT)
            {
                throw new TimeoutException($"Gave up after {EVENTUALLY_LIMIT.TotalSeconds:0} seconds waiting for: {what}.");
            }

            await Task.Delay(25);
        }
    }

    private async Task WriteAsync(Action<AppDbContext> write)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        write(db);
        await db.SaveChangesAsync();
    }

    private async Task<T> ReadAsync<T>(Func<AppDbContext, Task<T>> read)
    {
        using var scope = services.CreateScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }
}
