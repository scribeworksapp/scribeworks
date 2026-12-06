namespace ScribeWorks.WebApi.Features.Agents.Activity;

// One page of the log, newest first. NextCursor is opaque, and null on the last page.
public sealed record AgentActivityPage(IReadOnlyList<AgentActivity> Rows, string? NextCursor);
