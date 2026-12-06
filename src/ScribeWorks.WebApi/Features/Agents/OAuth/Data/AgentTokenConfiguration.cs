using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Agents.Connections;

namespace ScribeWorks.WebApi.Features.Agents.OAuth.Data;

// The AgentTokens table. The hash is unique, and the kind is stored by name.
public sealed class AgentTokenConfiguration : IEntityTypeConfiguration<AgentTokenRow>
{
    public void Configure(EntityTypeBuilder<AgentTokenRow> token)
    {
        token.ToTable("AgentTokens");
        token.HasOne<AgentConnection>().WithMany().HasForeignKey(t => t.ConnectionId).OnDelete(DeleteBehavior.Restrict);
        token.HasIndex(t => t.Hash).IsUnique();
        token.HasIndex(t => t.ConnectionId);
        token.Property(t => t.Kind).HasConversion<string>();
    }
}
