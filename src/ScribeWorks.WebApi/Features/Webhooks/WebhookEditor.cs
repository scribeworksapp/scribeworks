using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Webhooks;

// Making and changing a webhook: the blank form, read, create, update, delete, a new secret and turning it back on.
public interface IWebhookEditor
{
    Task<WebhookEditView> BlankAsync(string? scope);

    Task<WebhookEditView> GetAsync(string id);

    Task<WebhookSecretView> CreateAsync(WebhookInputRequest input);

    Task<WebhookEditView> UpdateAsync(string id, WebhookInputRequest input);

    Task DeleteAsync(string id);

    Task<WebhookSecretView> RotateAsync(string id, bool keepOld);

    Task TurnOnAsync(string id);
}

[RegisterPerRequest(For = typeof(IWebhookEditor))]
public class WebhookEditor(
    IWebhookAccess access,
    IWebhookInputChecks checks,
    IWebhookSecrets secrets,
    IEventCatalogue catalogue,
    IPayloadBuilder payloads,
    AppDbContext db,
    ICurrentUser currentUser,
    TimeProvider clock) : IWebhookEditor
{
    public const string SECRET_HINT_MASK = "whsec_••••";

    public const string ADMINS_ONLY = "Only an admin can add a server webhook.";

    public Task<WebhookEditView> BlankAsync(string? scope)
    {
        var chosen = ScopeOf(scope);
        return Task.FromResult(ViewOf(null, chosen, new HashSet<string>(), false, true, 0));
    }

    public async Task<WebhookEditView> GetAsync(string id)
    {
        var webhook = await access.FindAsync(id);
        return await ViewOfAsync(webhook);
    }

    public async Task<WebhookSecretView> CreateAsync(WebhookInputRequest input)
    {
        var scope = ScopeOf(input.Scope);
        var form = await checks.CheckAsync(input, scope);
        var webhook = new Webhook
        {
            Id = WebhookIds.NewWebhook(),
            Scope = scope,
            OwnerId = currentUser.Id!.Value,
            Name = form.Name,
            Url = form.Url,
            Events = form.Events,
            IncludeText = input.IncludeText,
            Active = input.Active,
            SecretProtected = "",
            SecretHint = "",
            CreatedAt = clock.GetUtcNow(),
        };
        var secret = secrets.New(webhook);
        db.Webhooks.Add(webhook);
        await db.SaveChangesAsync();
        return new WebhookSecretView(webhook.Id, secret);
    }

    public async Task<WebhookEditView> UpdateAsync(string id, WebhookInputRequest input)
    {
        var webhook = await access.FindAsync(id);
        var form = await checks.CheckAsync(input, webhook.Scope);
        webhook.Name = form.Name;
        webhook.Url = form.Url;
        webhook.Events = form.Events;
        webhook.IncludeText = input.IncludeText;
        // Only turning a webhook on from its page clears a turn-off, so the flag changes alone here.
        webhook.Active = input.Active;
        await db.SaveChangesAsync();
        return await ViewOfAsync(webhook);
    }

    public async Task DeleteAsync(string id)
    {
        var webhook = await access.FindAsync(id);
        webhook.DeletedAt = clock.GetUtcNow();
        await db.SaveChangesAsync();
    }

    public async Task<WebhookSecretView> RotateAsync(string id, bool keepOld)
    {
        var webhook = await access.FindAsync(id);
        var secret = secrets.Rotate(webhook, keepOld);
        await db.SaveChangesAsync();
        return new WebhookSecretView(webhook.Id, secret);
    }

    public async Task TurnOnAsync(string id)
    {
        var webhook = await access.FindAsync(id);
        webhook.Active = true;
        webhook.TurnedOffAt = null;
        webhook.TurnedOffReason = null;
        webhook.FailingSince = null;
        webhook.ConsecutiveFailures = 0;
        var now = clock.GetUtcNow();
        var notices = await db.WebhookNotices.Where(n => n.WebhookId == id && n.SeenAt == null).ToListAsync();
        foreach (var notice in notices)
        {
            notice.SeenAt = now;
        }
        await db.SaveChangesAsync();
    }

    // "server" is for admins; anything else is a personal webhook.
    private WebhookScope ScopeOf(string? scope)
    {
        if (scope != "server")
        {
            return WebhookScope.User;
        }
        return access.IsAdmin ? WebhookScope.Server : throw new ForbiddenException(ADMINS_ONLY);
    }

    private async Task<WebhookEditView> ViewOfAsync(Webhook webhook)
    {
        var count = await db.WebhookDeliveries.CountAsync(d => d.WebhookId == webhook.Id);
        return ViewOf(webhook, webhook.Scope, webhook.Events.Split(',', StringSplitOptions.RemoveEmptyEntries).ToHashSet(), webhook.IncludeText, webhook.Active, count);
    }

    private WebhookEditView ViewOf(Webhook? webhook, WebhookScope scope, HashSet<string> selected, bool includeText, bool active, int deliveries)
    {
        var events = catalogue.All
            .Select(e => new EventOptionView(e.Type, e.Description, selected.Contains(e.Type), e.Available, e.OffLabel, e.OffHint))
            .ToList();
        var samples = catalogue.All
            .Where(e => e.Available)
            .Select(e => new PayloadSampleView(e.Type, payloads.Sample(e.Type, false), payloads.Sample(e.Type, true)))
            .ToList();
        var oldSecretStops = webhook?.OldSecretUntil is { } until && until > clock.GetUtcNow()
            ? $"Old secret stops working {WebhookLabels.Time(until)}"
            : null;
        return new WebhookEditView(
            webhook?.Id,
            webhook?.Name ?? "",
            webhook?.Url ?? "",
            scope == WebhookScope.Server ? "server" : "user",
            access.IsAdmin,
            events,
            includeText,
            active,
            webhook == null ? null : WebhookStatusLabels.Of(webhook),
            webhook == null ? null : SECRET_HINT_MASK + webhook.SecretHint,
            oldSecretStops,
            deliveries,
            samples);
    }
}
