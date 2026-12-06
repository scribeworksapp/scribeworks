using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Connections;

namespace ScribeWorks.WebApi.Features.Agents.Activity;

// The AgentActivity table. SQLite ignores a column's length, so the target's limit is a check. The recording id is not a
// foreign key, so a row stays readable after its recording is gone.
public sealed class AgentActivityConfiguration : IEntityTypeConfiguration<AgentActivity>
{
    public void Configure(EntityTypeBuilder<AgentActivity> activity)
    {
        activity.ToTable("AgentActivity", table =>
            table.HasCheckConstraint("CK_AgentActivity_Target_Length", $"length(\"Target\") <= {AgentActivity.TARGET_MAX}"));
        activity.HasOne<User>().WithMany().HasForeignKey(a => a.UserId).OnDelete(DeleteBehavior.Restrict);
        activity.HasOne<AgentConnection>().WithMany().HasForeignKey(a => a.ConnectionId).OnDelete(DeleteBehavior.Restrict);
        activity.HasIndex(a => new { a.UserId, a.At });
        activity.Property(a => a.Target).HasMaxLength(AgentActivity.TARGET_MAX);
        activity.Property(a => a.Result).HasConversion<string>();
    }
}
