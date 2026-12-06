namespace ScribeWorks.WebApi.Features.Agents.Tools;

// A recording named in a tool result: its id, its title and the link that opens it.
public sealed record ToolRecording(Guid Id, string Title, string Url);
