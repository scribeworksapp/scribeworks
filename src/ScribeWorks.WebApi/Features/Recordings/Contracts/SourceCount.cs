namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>A source filter chip with its recording count.</summary>
public record SourceCount(string Kind, string Label, int Count);
