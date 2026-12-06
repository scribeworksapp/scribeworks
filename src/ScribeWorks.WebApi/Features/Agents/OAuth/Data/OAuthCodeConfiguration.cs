using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Connections;

namespace ScribeWorks.WebApi.Features.Agents.OAuth.Data;

// The OAuthCodes table, keyed by the code's hash. The expiry index is what the purge on each add walks.
public sealed class OAuthCodeConfiguration : IEntityTypeConfiguration<OAuthCodeRow>
{
    public void Configure(EntityTypeBuilder<OAuthCodeRow> code)
    {
        code.ToTable("OAuthCodes");
        code.HasKey(c => c.CodeHash);
        code.HasOne<OAuthClientRow>().WithMany().HasForeignKey(c => c.ClientId).OnDelete(DeleteBehavior.Restrict);
        code.HasOne<User>().WithMany().HasForeignKey(c => c.UserId).OnDelete(DeleteBehavior.Restrict);
        code.HasOne<AgentConnection>().WithMany().HasForeignKey(c => c.ConnectionId).OnDelete(DeleteBehavior.Restrict);
        code.HasIndex(c => c.ExpiresAt);
    }
}
