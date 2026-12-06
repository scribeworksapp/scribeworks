namespace ScribeWorks.WebApi.Features.Agents.Activity;

// What a tool call writes to the log. Target is cut to AgentActivity.TARGET_MAX characters.
public sealed record AgentActivityEntry(
    Guid UserId,
    Guid ConnectionId,
    string ClientName,
    string Tool,
    Guid? RecordingId,
    string Target,
    AgentActivityResult Result);
