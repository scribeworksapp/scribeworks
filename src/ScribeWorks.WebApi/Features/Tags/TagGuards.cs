using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Tags.Contracts;
using ScribeWorks.WebApi.Features.Tags.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Tags;

// The checks of the tags endpoints: 404 for a tag that isn't the caller's, 400 with the field named, 409 when the list is full.
// CheckAsync returns the cleaned values, ready to store.
[RegisterPerRequest]
public sealed class TagGuards(AppDbContext db, ICurrentUser currentUser)
{
    public static string FullMessage => $"You have {Tag.MAX_PER_PERSON} tags, the most you can have. Delete one to add another.";

    private static readonly char[] CommaLike = [',', '，', '、'];

    public async Task<Tag> OwnAsync(Guid id)
    {
        var userId = currentUser.Id;
        return await db.Tags.SingleOrDefaultAsync(t => t.Id == id && t.UserId == userId && t.DeletedAt == null)
            ?? throw new NotFoundException("That tag isn't on your list.");
    }

    // The values to store, or a refusal. exceptId is the tag being changed, so its own name is not "taken".
    public async Task<CheckedTag> CheckAsync(TagRequest? request, Guid? exceptId)
    {
        var body = request ?? throw new BadRequestException("Send the tag.");
        var name = TagText.Clean(body.Name);
        var description = TagText.Clean(body.Description);
        var colour = body.Colour?.Trim() ?? "";
        CheckName(name);
        if (description.Length > Tag.DESCRIPTION_MAX)
        {
            throw new BadRequestException($"Use at most {Tag.DESCRIPTION_MAX} characters.", "description");
        }
        if (!TagText.ColourPattern().IsMatch(colour))
        {
            throw new BadRequestException("Use # and six characters, such as #1d76db.", "colour");
        }

        var key = TagText.KeyOf(name);
        var userId = currentUser.Id;
        var taken = await db.Tags.AsNoTracking()
            .Where(t => t.UserId == userId && t.NameKey == key && t.DeletedAt == null && t.Id != exceptId)
            .Select(t => t.Name)
            .FirstOrDefaultAsync();
        if (taken != null)
        {
            throw NameTaken(taken);
        }

        return new CheckedTag(name, key, description, colour.ToLowerInvariant());
    }

    public async Task CheckRoomAsync()
    {
        var userId = currentUser.Id;
        var count = await db.Tags.CountAsync(t => t.UserId == userId && t.DeletedAt == null);
        if (count >= Tag.MAX_PER_PERSON)
        {
            throw new ConflictException(FullMessage);
        }
    }

    public static BadRequestException NameTaken(string existingName) => new($"You already have a tag called {existingName}.", "name");

    private static void CheckName(string name)
    {
        if (name.Length == 0)
        {
            throw new BadRequestException("Give the tag a name.", "name");
        }
        if (name.Length > Tag.NAME_MAX)
        {
            throw new BadRequestException($"Use at most {Tag.NAME_MAX} characters.", "name");
        }
        if (name.IndexOfAny(CommaLike) >= 0)
        {
            throw new BadRequestException("A tag name can't have a comma.", "name");
        }
        if (string.Equals(name, "none", StringComparison.OrdinalIgnoreCase))
        {
            throw new BadRequestException("A tag can't be called \"None\".", "name");
        }
    }
}

public sealed record CheckedTag(string Name, string NameKey, string Description, string Colour);
