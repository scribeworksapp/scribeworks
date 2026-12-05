using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Accounts;

namespace ScribeWorks.WebApi.Features.Webhooks.Data;

// The WebhookNotices table. People and webhooks are never hard-deleted, so the keys are Restrict.
public sealed class WebhookNoticeConfiguration : IEntityTypeConfiguration<WebhookNotice>
{
    public void Configure(EntityTypeBuilder<WebhookNotice> notice)
    {
        notice.HasKey(n => n.Id);
        notice.HasOne<User>().WithMany().HasForeignKey(n => n.UserId).OnDelete(DeleteBehavior.Restrict);
        notice.HasOne<Webhook>().WithMany().HasForeignKey(n => n.WebhookId).OnDelete(DeleteBehavior.Restrict);
        notice.HasIndex(n => new { n.UserId, n.SeenAt });
    }
}
