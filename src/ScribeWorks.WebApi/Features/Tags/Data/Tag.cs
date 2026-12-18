namespace ScribeWorks.WebApi.Features.Tags.Data;

// One of a person's tags. NameKey is the trimmed name in upper case (invariant), the key the unique index and every name match use.
// Description is "" when there is none, never null. Colour is "#" and six lower-case hex characters. Deleting a tag sets
// DeletedAt; nothing deletes a row, and its recording rows stay.
public class Tag
{
    public const int NAME_MAX = 40;
    public const int DESCRIPTION_MAX = 200;
    public const int COLOUR_LENGTH = 7;
    public const int MAX_PER_PERSON = 50;

    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public required string Name { get; set; }

    public required string NameKey { get; set; }

    public string Description { get; set; } = "";

    public required string Colour { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }

    public DateTimeOffset? DeletedAt { get; set; }
}
