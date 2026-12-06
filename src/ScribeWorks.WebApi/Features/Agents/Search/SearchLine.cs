namespace ScribeWorks.WebApi.Features.Agents.Search;

// A transcript line: At is m:ss (h:mm:ss from an hour) and Url is the recording's link plus ?t=<whole seconds>.
public sealed record SearchLine(long StartMs, string At, string Text, string Url, string? Speaker = null, Guid? SpeakerId = null);
