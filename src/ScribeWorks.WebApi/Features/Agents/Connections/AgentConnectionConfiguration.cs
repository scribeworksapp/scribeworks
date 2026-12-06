using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.OAuth.Data;

namespace ScribeWorks.WebApi.Features.Agents.Connections;

// The AgentConnections table. People are never deleted, so the user key is Restrict.
public sealed class AgentConnectionConfiguration : IEntityTypeConfiguration<AgentConnection>
{
    public void Configure(EntityTypeBuilder<AgentConnection> connection)
    {
        connection.HasOne<User>().WithMany().HasForeignKey(c => c.UserId).OnDelete(DeleteBehavior.Restrict);
        connection.HasOne<OAuthClientRow>().WithMany().HasForeignKey(c => c.ClientId).OnDelete(DeleteBehavior.Restrict);
        connection.HasIndex(c => new { c.UserId, c.RevokedAt });
    }
}
