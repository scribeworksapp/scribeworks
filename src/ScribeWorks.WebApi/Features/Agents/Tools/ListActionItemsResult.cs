namespace ScribeWorks.WebApi.Features.Agents.Tools;

// Hint is set only when there is nothing to list.
public sealed record ListActionItemsResult(IReadOnlyList<ActionItem> Items, string? NextCursor, string? Hint);
