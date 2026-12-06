using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Speakers;

public interface ISpeakerNames
{
    // The caller's own names starting with the prefix, most used first, at most 8.
    Task<SpeakerNamesView> SuggestAsync(string prefix);
}

[RegisterPerRequest(For = typeof(ISpeakerNames))]
public class SpeakerNames(AppDbContext db, ICurrentUser currentUser) : ISpeakerNames
{
    public const int MAX = 8;

    public async Task<SpeakerNamesView> SuggestAsync(string prefix)
    {
        var userId = currentUser.Id ?? throw new InvalidOperationException("Names are always asked for by a signed-in person.");
        var used = await db.Speakers
            .Where(s => s.Name != null && s.MergedIntoId == null && s.RemovedAt == null)
            .Join(db.Recordings.Where(r => r.UserId == userId && r.DeletedAt == null), s => s.RecordingId, r => r.Id, (s, r) => new { s.Name, r.Id })
            .ToListAsync();
        var start = (prefix ?? string.Empty).Trim();
        var rows = used
            .GroupBy(u => u.Name!.Trim(), StringComparer.OrdinalIgnoreCase)
            .Where(g => g.Key.StartsWith(start, StringComparison.OrdinalIgnoreCase))
            .Select(g => (Name: g.Key, Recordings: g.Select(u => u.Id).Distinct().Count()))
            .OrderByDescending(g => g.Recordings)
            .ThenBy(g => g.Name, StringComparer.OrdinalIgnoreCase)
            .Take(MAX)
            .Select(g => new SpeakerNameRow(g.Name, g.Recordings == 1 ? "1 recording" : $"{g.Recordings} recordings"))
            .ToList();
        return new SpeakerNamesView(rows);
    }
}
