using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Activity;
using ScribeWorks.WebApi.Features.Agents.Connections;
using ScribeWorks.WebApi.Features.Agents.OAuth;
using ScribeWorks.WebApi.Features.Agents.Settings.Views;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Agents.Settings;

[RegisterPerRequest(For = typeof(IAgentsPage))]
public sealed class AgentsPage(
    IAgentConnections connections,
    IAgentActivityLog activity,
    IAgentAccessSwitch accessSwitch,
    IPublicUrls urls,
    IUserAccounts accounts,
    ICurrentUser currentUser,
    AppDbContext db,
    TimeProvider clock) : IAgentsPage
{
    private const int PAGE_SIZE = 50;

    public async Task<AgentsPageView> GetAsync()
    {
        var userId = Me();
        var now = clock.GetUtcNow();
        var live = await connections.ListAsync(userId);
        var latest = live.Where(c => c.LastUsedAt != null).MaxBy(c => c.LastUsedAt);
        var isAdmin = (await accounts.FindAsync(userId))?.IsAdmin ?? false;
        return new AgentsPageView(
            urls.AdvertisedMcp,
            await accessSwitch.IsOnAsync(),
            isAdmin,
            live.Count == 0 ? null : AgentLabels.Summary(latest?.ClientName, latest?.LastUsedAt, now) ?? AgentLabels.NOT_USED,
            [.. live.Select(c => RowOf(c, now))]);
    }

    public async Task RevokeAsync(Guid id)
    {
        if (!await connections.RevokeAsync(Me(), id))
        {
            throw new NotFoundException("not_found");
        }
    }

    public async Task<AgentsPageView> SetEnabledAsync(bool enabled)
    {
        await accessSwitch.SetAsync(enabled);
        return await GetAsync();
    }

    public async Task<ActivityPageView> ActivityAsync(Guid? agent, string? before)
    {
        var userId = Me();
        var now = clock.GetUtcNow();
        var page = await activity.PageAsync(userId, agent, before, PAGE_SIZE);
        var oldest = now - AgentActivityLog.Retention;
        var names = await db.AgentActivity.AsNoTracking()
            .Where(a => a.UserId == userId && a.At >= oldest)
            .GroupBy(a => a.ConnectionId)
            .Select(g => new { Id = g.Key, Name = g.OrderByDescending(a => a.At).Select(a => a.ClientName).First() })
            .ToListAsync();
        return new ActivityPageView(
            [.. names.OrderBy(n => n.Name, StringComparer.OrdinalIgnoreCase).Select(n => new ActivityAgent(n.Id, n.Name))],
            [.. page.Rows.Select(r => new ActivityRow(
                r.Id,
                AgentLabels.When(r.At, now),
                r.ClientName,
                r.Tool,
                r.Target,
                ResultOf(r.Result),
                AgentLabels.Result(ResultOf(r.Result)),
                r.RecordingId is { } recording ? $"/recordings/{recording}" : null))],
            page.NextCursor);
    }

    private Guid Me() => currentUser.Id ?? throw new InvalidOperationException("signed_out");

    private static AgentRow RowOf(AgentConnectionView c, DateTimeOffset now) => new(
        c.Id,
        c.ClientName,
        c.ClientSite,
        AgentLabels.Day(c.ConnectedAt, now),
        AgentLabels.LastUsed(c.LastUsedAt, now),
        c.State == AgentConnectionState.Expired ? AgentStatus.Expired : AgentStatus.Active,
        c.Scope.Split(' ').Contains(OAuthScopes.RENAME));

    private static ActivityResult ResultOf(AgentActivityResult result) => result switch
    {
        AgentActivityResult.Ok => ActivityResult.Ok,
        AgentActivityResult.NotAllowed => ActivityResult.NotAllowed,
        AgentActivityResult.NotFound => ActivityResult.NotFound,
        _ => ActivityResult.Failed,
    };
}
