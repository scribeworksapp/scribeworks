using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Webhooks;

// The webhooks box of a recording page: the "Send to webhooks" switch and the webhooks that saw it.
public interface IRecordingWebhooks
{
    Task<RecordingWebhooksView> ViewAsync(Recording recording);

    Task<RecordingWebhooksView> SetAsync(Guid recordingId, bool send);
}

[RegisterPerRequest(For = typeof(IRecordingWebhooks))]
public class RecordingWebhooks(AppDbContext db, ICurrentUser currentUser, IWebhookAccess access) : IRecordingWebhooks
{
    public async Task<RecordingWebhooksView> ViewAsync(Recording recording)
    {
        // Newest first, so the first delivery seen for a webhook is the one the row shows. Test deliveries are left out.
        var deliveries = (await (
            from delivery in db.WebhookDeliveries.AsNoTracking()
            where delivery.RecordingId == recording.Id && !delivery.IsTest
            select delivery).ToListAsync())
            .OrderByDescending(d => d.CreatedAt).ThenBy(d => d.Id, StringComparer.Ordinal)
            .ToList();
        var newest = deliveries.GroupBy(d => d.WebhookId).ToDictionary(g => g.Key, g => g.First());
        var ids = newest.Keys.ToList();
        var webhooks = await db.Webhooks.AsNoTracking()
            .Where(w => ids.Contains(w.Id) && w.DeletedAt == null && (w.Scope == WebhookScope.Server || w.OwnerId == recording.UserId))
            .ToListAsync();

        var rows = webhooks
            .OrderBy(w => w.Scope == WebhookScope.Server)
            .ThenBy(w => w.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(w => w.Id, StringComparer.Ordinal)
            .Select(w => new RecordingWebhookRowView(
                w.Id,
                w.Name,
                w.Scope == WebhookScope.Server,
                LastLabel(newest[w.Id]),
                w.Scope == WebhookScope.Server && !access.IsAdmin ? null : $"/settings/webhooks/{w.Id}/deliveries?recording={recording.Id}"))
            .ToList();
        return new RecordingWebhooksView(recording.SendToWebhooks, rows);
    }

    public async Task<RecordingWebhooksView> SetAsync(Guid recordingId, bool send)
    {
        var userId = currentUser.Id ?? throw new InvalidOperationException("A recording is always reached by a signed-in person.");
        var recording = await db.Recordings.SingleOrDefaultAsync(r => r.Id == recordingId && r.UserId == userId && r.DeletedAt == null)
            ?? throw new NotFoundException("Recording not found.");
        recording.SendToWebhooks = send;
        await db.SaveChangesAsync();
        return await ViewAsync(recording);
    }

    // "200 · 5 Dec 2026, 10:54:10 UTC", "Skipped". A try that never got a reply says what went wrong in place of a status code.
    private static string LastLabel(WebhookDelivery delivery)
    {
        if (delivery.Status == DeliveryStatus.Skipped)
        {
            return "Skipped";
        }

        var what = delivery.LastStatusCode?.ToString() ?? delivery.LastError;
        if (what == null && delivery.Status is DeliveryStatus.Sending or DeliveryStatus.Retrying)
        {
            return "Sending";
        }
        // A finished delivery with no code and no error reads "–", as the webhooks list does.
        return $"{what ?? "–"} · {WebhookLabels.Time(delivery.LastTryAt ?? delivery.CreatedAt)}";
    }
}
