namespace ScribeWorks.WebApi.Features.Agents.Tools;

// One action item of a recording's current summary. Owner is null for "No owner said"; AtMs, AtLabel and Url are null when the item had no time.
public sealed record ActionItem(ToolRecording Recording, string? Owner, string Text, int? AtMs, string? AtLabel, string? Url);
