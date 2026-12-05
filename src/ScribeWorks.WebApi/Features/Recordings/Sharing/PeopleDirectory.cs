using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Recordings.Sharing;

// Who can be shared with: the approved people on this server (C5, D15).
public interface IPeopleDirectory
{
    // Approved people other than the caller whose name or email contains the text (case-insensitive), at most 10;
    // under 2 characters is empty.
    Task<PeopleSearchView> SearchAsync(string? query);

    // The approved people among these ids other than the caller, by id.
    Task<IReadOnlyDictionary<Guid, PersonMatch>> ShareableAsync(IReadOnlyCollection<Guid> ids);
}

[RegisterPerRequest(For = typeof(IPeopleDirectory))]
public class PeopleDirectory(AppDbContext db, ICurrentUser currentUser) : IPeopleDirectory
{
    private const int MIN_QUERY = 2;
    private const int MAX_RESULTS = 10;

    public async Task<PeopleSearchView> SearchAsync(string? query)
    {
        var needle = query?.Trim() ?? "";
        if (needle.Length < MIN_QUERY)
        {
            return new PeopleSearchView([]);
        }

        // Matched in memory: SQLite's LIKE folds ASCII case only, so "él" would not find "Élodie".
        var candidates = await Approved().ToListAsync();
        var people = candidates
            .Where(u => u.Name.Contains(needle, StringComparison.OrdinalIgnoreCase) || u.Email.Contains(needle, StringComparison.OrdinalIgnoreCase))
            .OrderBy(u => u.Name, StringComparer.OrdinalIgnoreCase).ThenBy(u => u.Email, StringComparer.OrdinalIgnoreCase)
            .Take(MAX_RESULTS)
            .ToList();
        return new PeopleSearchView(people.Select(MatchOf).ToList());
    }

    public async Task<IReadOnlyDictionary<Guid, PersonMatch>> ShareableAsync(IReadOnlyCollection<Guid> ids)
    {
        var people = await Approved().Where(u => ids.Contains(u.Id)).ToListAsync();
        return people.ToDictionary(u => u.Id, MatchOf);
    }

    private IQueryable<User> Approved()
    {
        var me = currentUser.Id;
        return db.Users.AsNoTracking().Where(u => u.State == UserState.Approved && u.Id != me);
    }

    private static PersonMatch MatchOf(User u) => new(u.Id, u.Name, u.Email, u.PhotoUrl);
}
