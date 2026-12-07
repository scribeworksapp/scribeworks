using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Data;
using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Summaries.Data;

namespace ScribeWorks.WebApi.Features.Accounts.Data;

// The Users table. Email is unique ignoring case (NOCASE collation), and State is stored by name.
public sealed class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> user)
    {
        if (user.Metadata.Model.FindAnnotation(DatabaseProviders.ProviderAnnotation)?.Value as string != DatabaseProviders.Postgres)
        {
            user.Property(u => u.Email).UseCollation("NOCASE");
        }
        user.HasIndex(u => u.Email).IsUnique();
        user.Property(u => u.State).HasConversion<string>();
        user.Property(u => u.SummaryMode).HasConversion<string>();
        // Existing rows get the defaults from the column; the sentinel is the default itself, so a person set to Verbatim or off is written as that.
        user.Property(u => u.CleanupAuto).HasDefaultValue(true).HasSentinel(true);
        user.Property(u => u.CleanupDefaultMode).HasConversion<string>().HasDefaultValue(CleanupMode.Light).HasSentinel(CleanupMode.Light);
        user.Property(u => u.CleanupOpenIn).HasConversion<string>().HasDefaultValue(CleanupOpenIn.Clean).HasSentinel(CleanupOpenIn.Clean);
        // Deleting a template (theirs or a server one) puts the person back on "not chosen" for the template.
        user.HasOne<SummaryTemplate>().WithMany().HasForeignKey(u => u.SummaryTemplateId).OnDelete(DeleteBehavior.SetNull);
    }
}
