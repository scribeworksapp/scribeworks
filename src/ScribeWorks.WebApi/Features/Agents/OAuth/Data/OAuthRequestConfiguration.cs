using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Agents.OAuth.Data;

// The OAuthRequests table. The expiry index is what the purge on each add walks.
public sealed class OAuthRequestConfiguration : IEntityTypeConfiguration<OAuthRequestRow>
{
    public void Configure(EntityTypeBuilder<OAuthRequestRow> request)
    {
        request.ToTable("OAuthRequests");
        request.HasKey(r => r.Id);
        request.HasOne<OAuthClientRow>().WithMany().HasForeignKey(r => r.ClientId).OnDelete(DeleteBehavior.Restrict);
        request.HasIndex(r => r.ExpiresAt);
    }
}
