using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Agents.Activity;

namespace ScribeWorks.WebApi.Tests.Agents.Settings;

// Its own fixture because it moves the clock a month, which the label assertions of AgentsSettingsTests can't share.
[TestFixture]
public class ActivityRetentionTests : Data.AgentsDataFixture
{
    [Test]
    public async Task ActivityPage_WhenRowsAreOlderThan30Days_ShouldNotShowThemOrTheirAgents()
    {
        const string ME = "activity-old@example.test";
        var connection = await ConnectAsync(ME);
        var userId = await UseAsync<Features.Accounts.IUserAccounts, Guid>(async accounts => (await accounts.SignInAsync(ME, "x", null)).Id);
        await UseAsync<IAgentActivityLog>(l => l.RecordAsync(new AgentActivityEntry(
            userId, connection.ConnectionId, CLAUDE, "list_recordings", null, "target", AgentActivityResult.Ok)));
        using var me = ClientFor(ME);
        var before = (await me.GetFromJsonAsync<JsonNode>("/api/agents/activity"))!;
        Clock.Advance(TimeSpan.FromDays(31));

        var after = (await me.GetFromJsonAsync<JsonNode>("/api/agents/activity"))!;

        before["rows"]!.AsArray().Count.ShouldBe(1);
        after["rows"]!.AsArray().ShouldBeEmpty();
        after["agents"]!.AsArray().ShouldBeEmpty();
    }
}
