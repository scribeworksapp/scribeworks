using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ScribeWorks.WebApi.Features.Accounts;

namespace ScribeWorks.WebApi.Features.Tags.Data;

// The Tags table. People are never deleted, so the user key is Restrict. A deleted tag keeps its row (DeletedAt), so its name
// can be used again: the unique index covers live tags only. SQLite ignores a column's length, so the limits are checks.
public sealed class TagConfiguration : IEntityTypeConfiguration<Tag>
{
    public void Configure(EntityTypeBuilder<Tag> tag)
    {
        tag.ToTable("Tags");
        tag.HasKey(t => t.Id);
        tag.Property(t => t.Id).ValueGeneratedNever();
        tag.HasOne<User>().WithMany().HasForeignKey(t => t.UserId).OnDelete(DeleteBehavior.Restrict);
        tag.HasIndex(t => new { t.UserId, t.NameKey }).IsUnique().HasFilter("\"DeletedAt\" IS NULL");
        tag.Property(t => t.Name).HasMaxLength(Tag.NAME_MAX);
        tag.Property(t => t.NameKey).HasMaxLength(Tag.NAME_MAX);
        tag.Property(t => t.Description).HasMaxLength(Tag.DESCRIPTION_MAX);
        tag.Property(t => t.Colour).HasMaxLength(Tag.COLOUR_LENGTH);
        tag.ToTable(table =>
        {
            table.HasCheckConstraint("CK_Tags_Name_Length", $"length(\"Name\") <= {Tag.NAME_MAX}");
            table.HasCheckConstraint("CK_Tags_Description_Length", $"length(\"Description\") <= {Tag.DESCRIPTION_MAX}");
        });
    }
}
