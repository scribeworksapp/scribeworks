namespace ScribeWorks.WebApi.Features.Agents.Tools;

// A speaker named in a tool result: Label is the name, or "Speaker N" while the speaker has none; Named says which.
public sealed record ToolSpeaker(Guid Id, string Label, bool Named);
