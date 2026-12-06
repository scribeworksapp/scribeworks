using System.Globalization;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Agents.Activity;

// A person's own record of what their agents did (D7), kept 30 days. It is not a log: a target may hold a recording title
// or a search query, and never transcript text.
public interface IAgentActivityLog
{
    // Adds the row and deletes the same person's rows older than 30 days in the same save (D16).
    Task RecordAsync(AgentActivityEntry entry);

    // The person's rows newest first, optionally of one connection. before is a NextCursor from an earlier page.
    // BadRequestException for a cursor that isn't one.
    Task<AgentActivityPage> PageAsync(Guid userId, Guid? connectionId, string? before, int size);
}

[RegisterPerRequest(For = typeof(IAgentActivityLog))]
public sealed class AgentActivityLog(AppDbContext db, TimeProvider clock) : IAgentActivityLog
{
    public static readonly TimeSpan Retention = TimeSpan.FromDays(30);

    public async Task RecordAsync(AgentActivityEntry entry)
    {
        var now = clock.GetUtcNow();
        var oldest = now - Retention;
        var expired = await db.AgentActivity.Where(a => a.UserId == entry.UserId && a.At < oldest).ToListAsync();
        db.AgentActivity.RemoveRange(expired);
        db.AgentActivity.Add(new AgentActivity
        {
            Id = Guid.NewGuid(),
            UserId = entry.UserId,
            ConnectionId = entry.ConnectionId,
            ClientName = entry.ClientName,
            Tool = entry.Tool,
            RecordingId = entry.RecordingId,
            Target = entry.Target.Length > AgentActivity.TARGET_MAX ? entry.Target[..AgentActivity.TARGET_MAX] : entry.Target,
            Result = entry.Result,
            At = now,
        });
        await db.SaveChangesAsync();
    }

    public async Task<AgentActivityPage> PageAsync(Guid userId, Guid? connectionId, string? before, int size)
    {
        // Rows are trimmed only when the person's next tool call is recorded, so the read cuts off at the same age.
        var oldest = clock.GetUtcNow() - Retention;
        var rows = db.AgentActivity.AsNoTracking().Where(a => a.UserId == userId && a.At >= oldest);
        if (connectionId != null)
        {
            rows = rows.Where(a => a.ConnectionId == connectionId);
        }
        if (before != null)
        {
            var (at, id) = ParseCursor(before);
            rows = rows.Where(a => a.At < at || (a.At == at && a.Id.CompareTo(id) < 0));
        }
        var page = await rows.OrderByDescending(a => a.At).ThenByDescending(a => a.Id).Take(size + 1).ToListAsync();
        if (page.Count <= size)
        {
            return new AgentActivityPage(page, null);
        }
        var shown = page[..size];
        return new AgentActivityPage(shown, CursorOf(shown[^1]));
    }

    private static string CursorOf(AgentActivity last) => $"{last.At.UtcTicks.ToString(CultureInfo.InvariantCulture)}.{last.Id:N}";

    private static (DateTimeOffset At, Guid Id) ParseCursor(string cursor)
    {
        var parts = cursor.Split('.');
        if (parts.Length == 2 && long.TryParse(parts[0], NumberStyles.None, CultureInfo.InvariantCulture, out var ticks)
            && ticks <= DateTimeOffset.MaxValue.Ticks && Guid.TryParseExact(parts[1], "N", out var id))
        {
            return (new DateTimeOffset(ticks, TimeSpan.Zero), id);
        }
        throw new BadRequestException("invalid_cursor");
    }
}
