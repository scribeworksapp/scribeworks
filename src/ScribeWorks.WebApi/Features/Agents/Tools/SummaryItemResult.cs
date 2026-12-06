namespace ScribeWorks.WebApi.Features.Agents.Tools;

// One bullet of a summary. Owner is null when nobody was named. AtMs, AtLabel (m:ss) and Url (the recording's link plus ?t=) are null when the bullet had no time.
public sealed record SummaryItemResult(string Text, string? Owner, int? AtMs, string? AtLabel, string? Url);
