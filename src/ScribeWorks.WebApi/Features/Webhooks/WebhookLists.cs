using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Webhooks;

// The webhook lists: the caller's own, the server's (admins), and the count the phone's Settings row shows.
public interface IWebhookLists
{
    Task<WebhooksPageView> MineAsync();

    Task<ServerWebhooksPageView> ServerAsync();

    Task<WebhooksSummaryView> SummaryAsync();
}

// Each list is at most three queries however many webhooks there are: the webhooks, the newest delivery of each, and one more.
[RegisterPerRequest(For = typeof(IWebhookLists))]
public class WebhookLists(AppDbContext db, ICurrentUser currentUser, IWebhookPublicOrigin origin) : IWebhookLists
{
    private const string SETTINGS_PATH = "/settings/webhooks";

    public async Task<WebhooksPageView> MineAsync()
    {
        var me = currentUser.Id!.Value;
        var mine = await db.Webhooks.AsNoTracking()
            .Where(w => w.Scope == WebhookScope.User && w.OwnerId == me && w.DeletedAt == null)
            .OrderByDescending(w => w.CreatedAt).ThenBy(w => w.Id)
            .ToListAsync();
        var last = await LastDeliveriesAsync(mine);
        var server = await (
            from webhook in db.Webhooks.AsNoTracking()
            join owner in db.Users.AsNoTracking() on webhook.OwnerId equals owner.Id
            where webhook.Scope == WebhookScope.Server && webhook.DeletedAt == null && webhook.Active && webhook.TurnedOffAt == null
            orderby webhook.CreatedAt descending, webhook.Id
            select new { Webhook = webhook, AddedBy = owner.Name }).ToListAsync();
        return new WebhooksPageView(
            origin.Host,
            [.. mine.Select(w => Row(w, last))],
            [.. server.Select(s => new ServerWebhookNoteView(
                s.Webhook.Name,
                WebhookRowLabels.Host(s.Webhook.Url),
                WebhookRowLabels.Events(s.Webhook),
                WebhookRowLabels.Content(s.Webhook),
                s.AddedBy))]);
    }

    public async Task<ServerWebhooksPageView> ServerAsync()
    {
        var webhooks = await db.Webhooks.AsNoTracking()
            .Where(w => w.Scope == WebhookScope.Server && w.DeletedAt == null)
            .OrderByDescending(w => w.CreatedAt).ThenBy(w => w.Id)
            .ToListAsync();
        var last = await LastDeliveriesAsync(webhooks);
        var people = await db.Users.CountAsync(u => u.State == UserState.Approved);
        return new ServerWebhooksPageView(
            WebhookRowLabels.People(people),
            [.. webhooks.Select(w => ServerRow(w, last))],
            [.. webhooks.Where(w => w.TurnedOffAt != null).Select(TurnedOffNote)]);
    }

    public async Task<WebhooksSummaryView> SummaryAsync()
    {
        var me = currentUser.Id!.Value;
        var mine = await db.Webhooks.AsNoTracking()
            .Where(w => w.Scope == WebhookScope.User && w.OwnerId == me && w.DeletedAt == null && w.Active && w.TurnedOffAt == null)
            .Select(w => w.FailingSince != null)
            .ToListAsync();
        var serverCount = await db.Webhooks.CountAsync(
            w => w.Scope == WebhookScope.Server && w.DeletedAt == null && w.Active && w.TurnedOffAt == null);
        return new WebhooksSummaryView(mine.Count, mine.Count(failing => failing), serverCount, origin.Origin + SETTINGS_PATH);
    }

    // The newest delivery of each webhook, in one query. Instants are stored as ticks, so the database can compare them.
    private async Task<Dictionary<string, WebhookDelivery>> LastDeliveriesAsync(List<Webhook> webhooks)
    {
        if (webhooks.Count == 0)
        {
            return [];
        }
        var ids = webhooks.Select(w => w.Id).ToList();
        var newest = await db.WebhookDeliveries.AsNoTracking()
            .Where(d => ids.Contains(d.WebhookId)
                && d.CreatedAt == db.WebhookDeliveries.Where(other => other.WebhookId == d.WebhookId).Max(other => other.CreatedAt))
            .ToListAsync();
        return newest.GroupBy(d => d.WebhookId).ToDictionary(g => g.Key, g => g.OrderBy(d => d.Id, StringComparer.Ordinal).First());
    }

    private static WebhookRowView Row(Webhook webhook, Dictionary<string, WebhookDelivery> last) => new(
        webhook.Id,
        webhook.Name,
        WebhookRowLabels.Url(webhook.Url),
        WebhookRowLabels.Events(webhook),
        WebhookRowLabels.EventsOf(webhook),
        WebhookStatusLabels.Of(webhook),
        WebhookRowLabels.LastDelivery(last.GetValueOrDefault(webhook.Id)));

    private static ServerWebhookRowView ServerRow(Webhook webhook, Dictionary<string, WebhookDelivery> last) => new(
        webhook.Id,
        webhook.Name,
        WebhookRowLabels.Url(webhook.Url),
        WebhookRowLabels.Events(webhook),
        WebhookRowLabels.EventsOf(webhook),
        WebhookStatusLabels.Of(webhook),
        WebhookRowLabels.LastDelivery(last.GetValueOrDefault(webhook.Id)),
        WebhookRowLabels.Content(webhook));

    private static TurnedOffNoteView TurnedOffNote(Webhook webhook)
    {
        var (title, text) = WebhookRowLabels.TurnedOff(webhook);
        return new TurnedOffNoteView(webhook.Id, title, text);
    }
}
