using System.Globalization;

namespace ScribeWorks.WebApi.Features.Accounts.Admin;

// One person in the admin list (C5, people.json). joinedLabel is formatted by the server, in UTC, so the SPA never builds a date.
public sealed record PersonRow(Guid Id, string Name, string Email, string? PhotoUrl, string State, bool IsAdmin, string JoinedLabel)
{
    private const string JOINED_FORMAT = "d MMM yyyy";

    public static PersonRow From(User user) => new(
        user.Id,
        user.Name,
        user.Email,
        user.PhotoUrl,
        user.State.ToString().ToLowerInvariant(),
        user.IsAdmin,
        user.CreatedAt.UtcDateTime.ToString(JOINED_FORMAT, CultureInfo.InvariantCulture));
}
