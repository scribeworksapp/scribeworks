namespace ScribeWorks.WebApi.Features.Summaries;

/// <summary>A summary rendered in one format, ready to send as a download.</summary>
public record SummaryFile(byte[] Content, string ContentType, string FileName);
