using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>A source filter chip with its recording count.</summary>
public record SourceCount([param: PhoneValues("mic", "file", "plaud")] string Kind, string Label, int Count);
