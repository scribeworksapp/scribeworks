using ScribeWorks.WebApi.Features.Agents.Activity;

namespace ScribeWorks.WebApi.Tests.Agents.Data;

[TestFixture]
public class ActivityTests : AgentsDataFixture
{
    [Test]
    public async Task Activity_WhenRecorded_ShouldDropRowsOlderThan30Days()
    {
        const string EMAIL = "activity-trim@example.test";
        var (connectionId, userId) = await ConnectedAsync(EMAIL);
        var other = await ConnectedAsync("activity-trim-other@example.test");
        await RecordAsync(userId, connectionId, "list_recordings");
        Clock.Advance(TimeSpan.FromDays(5));
        await RecordAsync(other.UserId, other.ConnectionId, "list_recordings");
        Clock.Advance(TimeSpan.FromDays(26));

        await RecordAsync(userId, connectionId, "get_recording");

        var page = await UseAsync<IAgentActivityLog, AgentActivityPage>(l => l.PageAsync(userId, null, null, 50));
        page.Rows.Select(r => r.Tool).ShouldBe(["get_recording"]);
        // The other person's row is 26 days old: still shown, so the trim was this person's only.
        (await UseAsync<IAgentActivityLog, AgentActivityPage>(l => l.PageAsync(other.UserId, null, null, 50))).Rows.Count.ShouldBe(1);
    }

    [Test]
    public async Task Activity_WhenRowsAreOlderThan30Days_ShouldNotBeShownEvenWithoutANewCall()
    {
        var (connectionId, userId) = await ConnectedAsync("activity-old@example.test");
        await RecordAsync(userId, connectionId, "list_recordings");
        Clock.Advance(TimeSpan.FromDays(29));
        await RecordAsync(userId, connectionId, "get_recording");
        Clock.Advance(TimeSpan.FromDays(2));

        var page = await UseAsync<IAgentActivityLog, AgentActivityPage>(l => l.PageAsync(userId, null, null, 50));

        page.Rows.Select(r => r.Tool).ShouldBe(["get_recording"], "the first row is 31 days old, the second 2");
    }

    [Test]
    public async Task Activity_WhenTargetIsLong_ShouldCutItTo300Characters()
    {
        var (connectionId, userId) = await ConnectedAsync("activity-cut@example.test");

        await UseAsync<IAgentActivityLog>(l => l.RecordAsync(new AgentActivityEntry(
            userId, connectionId, CLAUDE, "search_recordings", null, new string('x', 500), AgentActivityResult.Ok)));

        var row = (await UseAsync<IAgentActivityLog, AgentActivityPage>(l => l.PageAsync(userId, null, null, 50))).Rows.Single();
        row.Target.Length.ShouldBe(300);
    }

    [Test]
    public async Task Activity_WhenPaged_ShouldReturnNewestFirstWithACursor()
    {
        var (connectionId, userId) = await ConnectedAsync("activity-page@example.test");
        foreach (var tool in new[] { "one", "two", "three" })
        {
            await RecordAsync(userId, connectionId, tool);
            Clock.Advance(TimeSpan.FromSeconds(1));
        }
        await RecordAsync(userId, connectionId, "same-instant-a");
        await RecordAsync(userId, connectionId, "same-instant-b");

        var first = await UseAsync<IAgentActivityLog, AgentActivityPage>(l => l.PageAsync(userId, null, null, 3));
        var second = await UseAsync<IAgentActivityLog, AgentActivityPage>(l => l.PageAsync(userId, null, first.NextCursor, 3));

        first.NextCursor.ShouldNotBeNull();
        second.NextCursor.ShouldBeNull();
        first.Rows.Concat(second.Rows).Select(r => r.Tool).OrderBy(t => t).ShouldBe(["one", "same-instant-a", "same-instant-b", "three", "two"]);
        first.Rows.Concat(second.Rows).Select(r => r.Id).Distinct().Count().ShouldBe(5);
        first.Rows.Take(2).Select(r => r.Tool).OrderBy(t => t).ShouldBe(["same-instant-a", "same-instant-b"]);
        second.Rows[^1].Tool.ShouldBe("one");
    }

    [Test]
    public async Task Activity_WhenFilteredByConnection_ShouldReturnThatAgentsRows()
    {
        const string EMAIL = "activity-filter@example.test";
        var a = await ConnectedAsync(EMAIL, "claude.ai");
        var b = await ConnectedAsync(EMAIL, "other.example.com");
        await RecordAsync(a.UserId, a.ConnectionId, "list_recordings");
        await RecordAsync(b.UserId, b.ConnectionId, "get_recording");

        var page = await UseAsync<IAgentActivityLog, AgentActivityPage>(l => l.PageAsync(a.UserId, b.ConnectionId, null, 50));

        page.Rows.Select(r => r.Tool).ShouldBe(["get_recording"]);
    }

    [Test]
    public async Task Activity_WhenTheCursorIsNotOne_ShouldThrowBadRequest()
    {
        var (_, userId) = await ConnectedAsync("activity-bad@example.test");

        await Should.ThrowAsync<Infrastructure.BadRequestException>(() => UseAsync<IAgentActivityLog, AgentActivityPage>(l => l.PageAsync(userId, null, "nonsense", 50)));
    }

    private async Task<(Guid ConnectionId, Guid UserId)> ConnectedAsync(string email, string site = CLAUDE_SITE)
    {
        var (connectionId, _, _) = await ConnectAsync(email, site);
        var userId = await UseAsync<Features.Accounts.IUserAccounts, Guid>(async accounts => (await accounts.SignInAsync(email, "x", null)).Id);
        return (connectionId, userId);
    }

    private Task RecordAsync(Guid userId, Guid connectionId, string tool)
        => UseAsync<IAgentActivityLog>(l => l.RecordAsync(new AgentActivityEntry(userId, connectionId, CLAUDE, tool, null, "target", AgentActivityResult.Ok)));
}
