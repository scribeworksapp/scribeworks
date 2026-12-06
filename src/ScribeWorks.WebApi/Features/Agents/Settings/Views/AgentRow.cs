namespace ScribeWorks.WebApi.Features.Agents.Settings.Views;

// One connected agent in Settings › Agents (agents-page.json). Site is the host the client gave; the labels are made on the server.
public sealed record AgentRow(
    Guid Id,
    string Name,
    string Site,
    string ConnectedLabel,
    string LastUsedLabel,
    AgentStatus Status,
    bool CanRename);
