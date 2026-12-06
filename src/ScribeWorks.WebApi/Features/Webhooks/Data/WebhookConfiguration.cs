using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Accounts;

namespace ScribeWorks.WebApi.Features.Webhooks.Data;

// The Webhooks table. People are never deleted, so the owner key is Restrict. SQLite ignores a column's length, so the
// name and address limits are checks.
public sealed class WebhookConfiguration : IEntityTypeConfiguration<Webhook>
{
    public void Configure(EntityTypeBuilder<Webhook> webhook)
    {
        webhook.HasKey(w => w.Id);
        webhook.HasOne<User>().WithMany().HasForeignKey(w => w.OwnerId).OnDelete(DeleteBehavior.Restrict);
        webhook.HasIndex(w => w.OwnerId);
        webhook.Property(w => w.Scope).HasConversion<string>();
        webhook.Property(w => w.Name).HasMaxLength(Webhook.NAME_MAX);
        webhook.Property(w => w.Url).HasMaxLength(Webhook.URL_MAX);
        webhook.ToTable(table =>
        {
            table.HasCheckConstraint("CK_Webhooks_Name_Length", $"length(\"Name\") BETWEEN 1 AND {Webhook.NAME_MAX}");
            table.HasCheckConstraint("CK_Webhooks_Url_Length", $"length(\"Url\") <= {Webhook.URL_MAX}");
            table.HasCheckConstraint("CK_Webhooks_Scope", "\"Scope\" IN ('User', 'Server')");
        });
    }
}
