using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Accounts.Invites.Data;

// The Invites table. People are never deleted, so both user keys are Restrict.
public sealed class InviteConfiguration : IEntityTypeConfiguration<Invite>
{
    public void Configure(EntityTypeBuilder<Invite> invite)
    {
        invite.HasOne<User>().WithMany().HasForeignKey(i => i.InvitedByUserId).OnDelete(DeleteBehavior.Restrict);
        invite.HasOne<User>().WithMany().HasForeignKey(i => i.UsedByUserId).OnDelete(DeleteBehavior.Restrict);
        invite.HasIndex(i => i.TokenHash).IsUnique();
        invite.HasIndex(i => i.Email);
    }
}
