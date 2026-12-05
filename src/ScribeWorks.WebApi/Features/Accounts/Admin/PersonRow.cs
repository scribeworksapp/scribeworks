using System.Globalization;

namespace ScribeWorks.WebApi.Features.Accounts.Admin;

// One person in the admin list (C3, people.json). joinedLabel is formatted by the server, in UTC, so the SPA never builds a date.
// Status: Approved is "active", Pending "waiting", Rejected "disabled" (no new state).
public sealed record PersonRow(
    Guid Id,
    string Name,
    string Email,
    string? PhotoUrl,
    string Role,
    string Status,
    int Recordings,
    string JoinedLabel,
    bool IsYou)
{
    private const string JOINED_FORMAT = "d MMM yyyy";

    public static PersonRow From(User user, int recordings, Guid? currentUserId) => new(
        user.Id,
        user.Name,
        user.Email,
        user.PhotoUrl,
        user.IsAdmin ? "admin" : "member",
        user.State switch
        {
            UserState.Approved => "active",
            UserState.Pending => "waiting",
            _ => "disabled",
        },
        recordings,
        user.CreatedAt.UtcDateTime.ToString(JOINED_FORMAT, CultureInfo.InvariantCulture),
        user.Id == currentUserId);
}
