using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// The webhook outlet of the event bus (contract H7): turns an event into one delivery for each webhook that wants it, and
// sends the first try. A recording kept out of webhooks gets a Skipped row instead, so the log still shows why nothing went.
[RegisterPerRequest(For = typeof(IEventOutlet))]
public sealed class WebhookOutlet(
    AppDbContext db,
    IPayloadBuilder payloads,
    IDeliverySender sender,
    TimeProvider clock,
    ILogger<WebhookOutlet> logger) : IEventOutlet
{
    public const string OPTED_OUT = "opted out";

    public string Name => "webhooks";

    public async Task HandleAsync(RecordingEvent e, CancellationToken ct)
    {
        var webhooks = await MatchingAsync(e, ct);
        if (webhooks.Count == 0)
        {
            return;
        }
        // The recording row is still there after a delete (soft delete), so it is read the same way for every event.
        var recording = await db.Recordings.AsNoTracking().SingleOrDefaultAsync(r => r.Id == e.RecordingId, ct);
        var owner = await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == e.OwnerId, ct);
        foreach (var webhook in webhooks)
        {
            try
            {
                await DeliverAsync(e, webhook, recording?.Title ?? "", owner?.Name ?? "", recording is { SendToWebhooks: false }, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // One webhook failing never stops the next. Ids only: a body or a secret must not reach the log.
                logger.LogError(ex, "Could not deliver event {EventId} to webhook {WebhookId}", e.Id, webhook.Id);
                db.ChangeTracker.Clear();
            }
        }
    }

    private async Task<List<Webhook>> MatchingAsync(RecordingEvent e, CancellationToken ct)
    {
        var candidates = await db.Webhooks.AsNoTracking()
            .Where(w => w.DeletedAt == null && w.Active && w.TurnedOffAt == null && (w.Scope == WebhookScope.Server || w.OwnerId == e.OwnerId))
            .ToListAsync(ct);
        return candidates.Where(w => w.Events.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Contains(e.Type)).ToList();
    }

    private async Task DeliverAsync(RecordingEvent e, Webhook webhook, string title, string ownerName, bool optedOut, CancellationToken ct)
    {
        var delivery = new WebhookDelivery
        {
            Id = WebhookIds.NewDelivery(),
            WebhookId = webhook.Id,
            EventId = e.Id,
            EventType = e.Type,
            RecordingId = e.RecordingId,
            RecordingTitle = title,
            OwnerName = ownerName,
            Status = optedOut ? DeliveryStatus.Skipped : DeliveryStatus.Sending,
            SkipReason = optedOut ? OPTED_OUT : null,
            Body = optedOut ? null : await payloads.BuildAsync(e, webhook),
            CreatedAt = clock.GetUtcNow(),
        };
        db.WebhookDeliveries.Add(delivery);
        await db.SaveChangesAsync(ct);
        if (!optedOut)
        {
            await sender.SendAsync(delivery.Id, isRedelivery: false, ct);
        }
    }
}
