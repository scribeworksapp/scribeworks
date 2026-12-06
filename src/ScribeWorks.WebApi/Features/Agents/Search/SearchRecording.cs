namespace ScribeWorks.WebApi.Features.Agents.Search;

public sealed record SearchRecording(Guid Id, string Title, DateTimeOffset RecordedAt, string Url);
