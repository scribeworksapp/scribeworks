using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Webhooks;

// The notices the web banner shows when one of the caller's webhooks was turned off.
public interface IWebhookNotices
{
    Task<NoticesView> ListAsync();

    Task SeenAsync(Guid noticeId);
}

[RegisterPerRequest(For = typeof(IWebhookNotices))]
public class WebhookNotices(AppDbContext db, ICurrentUser currentUser, TimeProvider clock) : IWebhookNotices
{
    public const string NOT_FOUND = "Notice not found.";

    public async Task<NoticesView> ListAsync()
    {
        var mine = await db.WebhookNotices.AsNoTracking()
            .Where(n => n.UserId == currentUser.Id && n.SeenAt == null)
            .ToListAsync();
        return new NoticesView(mine
            .OrderByDescending(n => n.CreatedAt)
            .ThenByDescending(n => n.Id)
            .Select(n => new NoticeView(n.Id, n.Title, n.Text, $"/settings/webhooks/{n.WebhookId}/deliveries"))
            .ToList());
    }

    public async Task SeenAsync(Guid noticeId)
    {
        var notice = await db.WebhookNotices.SingleOrDefaultAsync(n => n.Id == noticeId && n.UserId == currentUser.Id)
            ?? throw new NotFoundException(NOT_FOUND);
        notice.SeenAt ??= clock.GetUtcNow();
        await db.SaveChangesAsync();
    }
}
