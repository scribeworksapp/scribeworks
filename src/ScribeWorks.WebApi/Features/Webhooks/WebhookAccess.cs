using System.Security.Claims;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Webhooks;

// Who may reach a webhook (H0): a personal webhook is its owner's alone, a server webhook is any admin's. Everyone else, and
// a deleted webhook, hears "not found", so nobody learns that someone else's webhook exists.
public interface IWebhookAccess
{
    // The tracked entity, so the caller can change it and save. NotFoundException by the rule above.
    Task<Webhook> FindAsync(string id);

    bool IsAdmin { get; }
}

// AG0009 asks for fields rather than the whole accessor, but the accessor is how a service reaches the request's principal.
#pragma warning disable AG0009
[RegisterPerRequest(For = typeof(IWebhookAccess))]
public class WebhookAccess(AppDbContext db, ICurrentUser currentUser, IHttpContextAccessor http) : IWebhookAccess
{
    public const string NOT_FOUND = "Webhook not found.";

    public bool IsAdmin => http.HttpContext?.User.FindFirstValue(ScribeWorksClaims.IS_ADMIN) == SessionPrincipal.IS_ADMIN_VALUE;

    public async Task<Webhook> FindAsync(string id)
    {
        var webhook = await db.Webhooks.SingleOrDefaultAsync(w => w.Id == id && w.DeletedAt == null);
        var allowed = webhook?.Scope == WebhookScope.Server ? IsAdmin : webhook != null && webhook.OwnerId == currentUser.Id;
        return allowed ? webhook! : throw new NotFoundException(NOT_FOUND);
    }
}
