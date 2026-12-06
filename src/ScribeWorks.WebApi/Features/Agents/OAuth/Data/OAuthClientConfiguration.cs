using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Agents.OAuth.Data;

// The OAuthClients table, keyed by client_id. Clients are never deleted, since connections point at them.
public sealed class OAuthClientConfiguration : IEntityTypeConfiguration<OAuthClientRow>
{
    public void Configure(EntityTypeBuilder<OAuthClientRow> client)
    {
        client.ToTable("OAuthClients");
        client.HasKey(c => c.ClientId);
    }
}
