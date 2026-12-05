using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ScribeWorks.WebApi.Features.Accounts.Data;

// The Users table. Email is unique ignoring case (NOCASE collation), and State is stored by name.
public sealed class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> user)
    {
        user.Property(u => u.Email).UseCollation("NOCASE");
        user.HasIndex(u => u.Email).IsUnique();
        user.Property(u => u.State).HasConversion<string>();
    }
}
