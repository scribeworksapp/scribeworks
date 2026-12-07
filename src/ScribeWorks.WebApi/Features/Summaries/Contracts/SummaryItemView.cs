namespace ScribeWorks.WebApi.Features.Summaries.Contracts;

/// <summary>
/// One bullet of a section. Owner is set for an action item someone was named for; NoOwnerSaid is true for "No owner said".
/// AtMs and AtLabel are null when the bullet had no time, and then there is no link.
/// </summary>
public record SummaryItemView(string Text, string? Owner, bool NoOwnerSaid, int? AtMs, string? AtLabel, Guid? OwnerSpeakerId);
