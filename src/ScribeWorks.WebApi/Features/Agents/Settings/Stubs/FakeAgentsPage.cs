using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Agents.Settings.Views;

namespace ScribeWorks.WebApi.Features.Agents.Settings.Stubs;

// The data of agents-page.json and activity-page.json, with no state: the shapes the web and the phone build against.
#pragma warning disable S1135
// TODO: replaced by the real service
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(IAgentsPage))]
public sealed class FakeAgentsPage : IAgentsPage
{
    private static readonly Guid ClaudeId = Guid.Parse("7c1e9a52-3b84-4d6f-a0e1-52f8c4b97d13");
    private static readonly Guid CursorId = Guid.Parse("e4a86b10-9d27-4c35-8f1a-0b6d3e72c948");
    private const string RECORDING = "/recordings/3f9b2c6a-8e14-4d70-95a1-c7e0d4b83f52";

    public Task<AgentsPageView> GetAsync() => Task.FromResult(Page(enabled: true));

    public Task RevokeAsync(Guid id) => Task.CompletedTask;

    public Task<AgentsPageView> SetEnabledAsync(bool enabled) => Task.FromResult(Page(enabled));

    public Task<ActivityPageView> ActivityAsync(Guid? agent, string? before) => Task.FromResult(new ActivityPageView(
        [new ActivityAgent(ClaudeId, "Claude"), new ActivityAgent(CursorId, "Cursor")],
        [
            Row("0b3d5f71-2a94-4e68-b1c0-9d7e3a5f8c26", "Today 10:44", "Claude", "get_recording", "A recording that is gone", ActivityResult.NotFound, "Not found", null),
            Row("5d8f1a36-7c20-4b94-a3e5-1f6b8c0d2e47", "Today 10:41", "Claude", "get_transcript", "Weekly team sync · 13:30–15:30", ActivityResult.Ok, "OK", RECORDING),
            Row("a91c4e07-6b35-4f82-8d1a-3e5c7f9b0d64", "Today 10:40", "Cursor", "rename_recording", "Weekly sync → Weekly team sync", ActivityResult.NotAllowed, "Not allowed", RECORDING),
            Row("c27e8b50-1d49-4a63-9f0c-6a4d2e8b1f95", "Yesterday 16:02", "Claude", "search_recordings", "\"launch date\" · 3 found", ActivityResult.Failed, "Failed", null),
        ],
        "MjAyNi0xMi0wNVQxNjowMjowMA"));

    private static AgentsPageView Page(bool enabled) => new(
        "https://scribe.example.com/mcp",
        enabled,
        CanSwitch: true,
        "Claude used today 10:41",
        [
            new AgentRow(ClaudeId, "Claude", "claude.ai", "Tue 2 Dec", "Today 10:41", AgentStatus.Active, CanRename: true),
            new AgentRow(CursorId, "Cursor", "cursor.com", "Mon 3 Nov", "Not used yet", AgentStatus.Expired, CanRename: false),
        ]);

    private static ActivityRow Row(string id, string whenLabel, string agentName, string tool, string onLabel, ActivityResult result, string resultLabel, string? recordingUrl)
        => new(Guid.Parse(id), whenLabel, agentName, tool, onLabel, result, resultLabel, recordingUrl);
}
