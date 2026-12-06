using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Features.Webhooks.Data;

// The WebhookDeliveries table. The status is stored by name and a check holds it to the enum's names. Webhooks and
// recordings are soft-deleted, so the keys are Restrict.
public sealed class WebhookDeliveryConfiguration : IEntityTypeConfiguration<WebhookDelivery>
{
    public void Configure(EntityTypeBuilder<WebhookDelivery> delivery)
    {
        delivery.HasKey(d => d.Id);
        delivery.HasOne<Webhook>().WithMany().HasForeignKey(d => d.WebhookId).OnDelete(DeleteBehavior.Restrict);
        delivery.HasOne<Recording>().WithMany().HasForeignKey(d => d.RecordingId).OnDelete(DeleteBehavior.Restrict);
        delivery.HasIndex(d => new { d.WebhookId, d.CreatedAt });
        delivery.HasIndex(d => d.RecordingId);
        delivery.Property(d => d.Status).HasConversion<string>();
        var statuses = string.Join(", ", Enum.GetNames<DeliveryStatus>().Select(name => $"'{name}'"));
        delivery.ToTable(table => table.HasCheckConstraint("CK_WebhookDeliveries_Status", $"\"Status\" IN ({statuses})"));
    }
}
