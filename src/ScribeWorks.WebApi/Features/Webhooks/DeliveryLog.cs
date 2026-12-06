using System.Text.Encodings.Web;
using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Webhooks;

// A webhook's delivery log: a page of deliveries, and one delivery with its tries.
public interface IDeliveryLog
{
    Task<DeliveriesPageView> PageAsync(string id, string? filter, string? eventType, Guid? recording, string? after);

    Task<DeliveryDetailView> DetailAsync(string id, string deliveryId);
}

// AG0009 asks for fields rather than the whole accessor, but the accessor is how a service reaches the request's own address.
#pragma warning disable AG0009
[RegisterPerRequest(For = typeof(IDeliveryLog))]
public class DeliveryLog(IWebhookAccess access, AppDbContext db, IConfiguration configuration, IHttpContextAccessor http) : IDeliveryLog
{
    public const int PAGE_SIZE = 25;

    public const string RETENTION_LABEL = "Deliveries are kept for 30 days";

    public const string DELIVERY_NOT_FOUND = "Delivery not found.";

    public const string UNKNOWN_FILTER = "The filter must be all, failed, retrying or skipped.";

    public const string UNKNOWN_CURSOR = "That page could not be found.";

    // How many of the newest tries the banner looks at to count the failures in a row.
    private const int BANNER_LOOKBACK = 50;

    private static readonly JsonWriterOptions PrettyJson = new()
    {
        Indented = true,
        NewLine = "\n",
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    public async Task<DeliveriesPageView> PageAsync(string id, string? filter, string? eventType, Guid? recording, string? after)
    {
        var webhook = await access.FindAsync(id);
        var status = StatusOfFilter(filter);
        var cursor = ReadCursor(after);

        var ofWebhook = db.WebhookDeliveries.AsNoTracking().Where(d => d.WebhookId == id);
        var ofRecording = recording is { } r ? ofWebhook.Where(d => d.RecordingId == r) : ofWebhook;
        var matching = eventType is { Length: > 0 } ? ofRecording.Where(d => d.EventType == eventType) : ofRecording;
        if (status is { } only)
        {
            matching = matching.Where(d => d.Status == only);
        }
        var total = await matching.CountAsync();
        if (cursor is { } c)
        {
            matching = matching.Where(d => d.CreatedAt < c.CreatedAt || (d.CreatedAt == c.CreatedAt && d.Id.CompareTo(c.Id) > 0));
        }

        var remaining = cursor == null ? total : await matching.CountAsync();
        var fetched = await matching.OrderByDescending(d => d.CreatedAt).ThenBy(d => d.Id).Take(PAGE_SIZE + 1).ToListAsync();
        var shown = fetched.Take(PAGE_SIZE).ToList();
        var counts = await CountsAsync(ofRecording);
        var events = await ofWebhook.Select(d => d.EventType).Distinct().ToListAsync();

        return new DeliveriesPageView(
            await HeadAsync(webhook),
            await BannerAsync(webhook),
            counts,
            events.OrderBy(e => EventOrder(e)).ThenBy(e => e, StringComparer.Ordinal).ToList(),
            RETENTION_LABEL,
            shown.Select(Row).ToList(),
            $"Showing {total - remaining + shown.Count} of {total}",
            fetched.Count > PAGE_SIZE ? DeliveryLabels.Cursor(shown[^1]) : null);
    }

    public async Task<DeliveryDetailView> DetailAsync(string id, string deliveryId)
    {
        var webhook = await access.FindAsync(id);
        var delivery = await db.WebhookDeliveries.AsNoTracking().SingleOrDefaultAsync(d => d.Id == deliveryId && d.WebhookId == id)
            ?? throw new NotFoundException(DELIVERY_NOT_FOUND);
        var attempts = (await db.WebhookAttempts.AsNoTracking().Where(a => a.DeliveryId == deliveryId).ToListAsync())
            .OrderBy(a => a.Number).ToList();
        var first = attempts.FirstOrDefault();

        return new DeliveryDetailView(
            delivery.Id,
            await HeadAsync(webhook),
            delivery.EventType,
            delivery.RecordingTitle,
            await RecordingUrlAsync(delivery.RecordingId),
            delivery.OwnerName,
            WebhookLabels.Time(delivery.CreatedAt),
            DeliveryLabels.Tries(delivery),
            DeliveryLabels.Status(delivery),
            HttpMethod.Post.Method,
            first?.Url ?? webhook.Url,
            first == null ? [] : Headers(first.RequestHeaders),
            delivery.Body == null ? null : Pretty(delivery.Body),
            attempts.Select(a => Try(a, delivery.IsTest)).ToList(),
            DeliveryLabels.CanRedeliver(delivery));
    }

    private static DeliveryRowView Row(WebhookDelivery d) => new(
        d.Id,
        WebhookLabels.Time(d.CreatedAt),
        d.EventType,
        d.RecordingTitle,
        DeliveryLabels.Http(d.LastStatusCode, d.LastError),
        DeliveryLabels.Duration(d.LastDurationMs),
        DeliveryLabels.Tries(d),
        DeliveryLabels.Status(d),
        DeliveryLabels.CanRedeliver(d));

    private static TryRowView Try(WebhookAttempt a, bool isTest) => new(
        a.Number,
        WebhookLabels.Time(a.At),
        DeliveryLabels.Http(a.StatusCode, a.Error),
        WebhookLabels.Duration(a.DurationMs),
        DeliveryLabels.Note(a, isTest),
        a.ResponseHeaders,
        a.ResponseBody);

    private static int EventOrder(string type)
    {
        var index = Array.IndexOf(EventTypes.All.ToArray(), type);
        return index < 0 ? int.MaxValue : index;
    }

    // The status the filter keeps, or null for all of them.
    private static DeliveryStatus? StatusOfFilter(string? filter) => filter switch
    {
        null or "" or "all" => null,
        "failed" => DeliveryStatus.Failed,
        "retrying" => DeliveryStatus.Retrying,
        "skipped" => DeliveryStatus.Skipped,
        _ => throw new BadRequestException(UNKNOWN_FILTER),
    };

    private static (DateTimeOffset CreatedAt, string Id)? ReadCursor(string? after)
    {
        if (string.IsNullOrEmpty(after))
        {
            return null;
        }

        return DeliveryLabels.TryReadCursor(after, out var createdAt, out var id) ? (createdAt, id) : throw new BadRequestException(UNKNOWN_CURSOR);
    }

    // For the whole webhook, after the recording filter and before the others.
    private static async Task<DeliveryCountsView> CountsAsync(IQueryable<WebhookDelivery> deliveries)
    {
        var byStatus = await deliveries.GroupBy(d => d.Status).Select(g => new { Status = g.Key, Count = g.Count() }).ToListAsync();
        int Of(DeliveryStatus status) => byStatus.Where(g => g.Status == status).Sum(g => g.Count);
        return new DeliveryCountsView(byStatus.Sum(g => g.Count), Of(DeliveryStatus.Failed), Of(DeliveryStatus.Retrying), Of(DeliveryStatus.Skipped));
    }

    private async Task<WebhookHeadView> HeadAsync(Webhook webhook) => new(
        webhook.Id,
        webhook.Name,
        webhook.Scope == WebhookScope.Server,
        WebhookStatusLabels.Of(webhook),
        await db.WebhookDeliveries.CountAsync(d => d.WebhookId == webhook.Id));

    private async Task<LogBannerView?> BannerAsync(Webhook webhook)
    {
        var status = WebhookStatusLabels.Of(webhook);
        if (status.Kind == WebhookStatusLabels.TURNED_OFF)
        {
            var why = string.IsNullOrWhiteSpace(webhook.TurnedOffReason) ? "" : $" ({webhook.TurnedOffReason})";
            var stopped = webhook.TurnedOffAt is { } at ? $" on {WebhookLabels.Time(at)}" : "";
            return new LogBannerView(
                $"{webhook.Name} was turned off",
                $"10 deliveries in a row failed{why}, so it stopped{stopped}. Events since then were not kept for it.",
                false,
                // FindAsync has already limited the caller to who may edit it: the owner, or an admin for a server webhook.
                webhook.TurnedOffAt != null);
        }
        if (status.Kind != WebhookStatusLabels.FAILING)
        {
            return null;
        }

        var newest = (await (
            from attempt in db.WebhookAttempts.AsNoTracking()
            join delivery in db.WebhookDeliveries.AsNoTracking().Where(d => d.WebhookId == webhook.Id && !d.IsTest) on attempt.DeliveryId equals delivery.Id
            orderby attempt.At descending, attempt.Number descending
            select attempt).Take(BANNER_LOOKBACK).ToListAsync()).TakeWhile(a => !DeliveryLabels.IsSuccess(a)).ToList();
        var title = newest.Count switch
        {
            0 => $"{webhook.Name} is failing",
            1 => $"The last try got {DeliveryLabels.Reason(newest[0])}",
            _ => $"The last {newest.Count} tries got {DeliveryLabels.Reason(newest[0])}",
        };
        var canRetryNow = await db.WebhookDeliveries.AnyAsync(d => d.WebhookId == webhook.Id && d.Status == DeliveryStatus.Retrying);
        return new LogBannerView(
            title,
            "ScribeWorks retries after 1 minute, 1 hour and 6 hours. If 10 deliveries in a row fail, it turns this webhook off and tells you.",
            canRetryNow,
            false);
    }

    // The recording's page on this server, unless it is gone (or the delivery has no recording, as a test one doesn't).
    private async Task<string?> RecordingUrlAsync(Guid? recordingId)
    {
        if (recordingId is not { } id || !await db.Recordings.AnyAsync(r => r.Id == id && r.DeletedAt == null))
        {
            return null;
        }

        var request = http.HttpContext?.Request;
        var origin = configuration[DeviceSignIn.PUBLIC_URL_SETTING] ?? (request == null ? "" : $"{request.Scheme}://{request.Host}");
        return $"{origin.TrimEnd('/')}/recordings/{id}";
    }

    // The saved "name: value" lines; the signature is the one to point at.
    private static List<HeaderView> Headers(string lines)
        => lines.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(line => line.Split(':', 2, StringSplitOptions.TrimEntries))
            .Where(parts => parts.Length == 2)
            .Select(parts => new HeaderView(parts[0], parts[1], string.Equals(parts[0], "webhook-signature", StringComparison.OrdinalIgnoreCase)))
            .ToList();

    // The body as it was sent, laid out for reading. Anything that isn't JSON is shown as it is.
    private static string Pretty(string body)
    {
        try
        {
            using var document = JsonDocument.Parse(body);
            using var stream = new MemoryStream();
            using (var writer = new Utf8JsonWriter(stream, PrettyJson))
            {
                document.WriteTo(writer);
            }

            return System.Text.Encoding.UTF8.GetString(stream.ToArray());
        }
        catch (JsonException)
        {
            return body;
        }
    }
}
#pragma warning restore AG0009
