namespace ScribeWorks.WebApi.Features.Agents.Settings.Views;

// GET /api/agents (agents-page.json): the server's MCP address, the admin switch and the caller's own live connections, newest first.
public sealed record AgentsPageView(
    string McpUrl,
    bool Enabled,
    bool CanSwitch,
    string? SummaryLabel,
    IReadOnlyList<AgentRow> Agents);
