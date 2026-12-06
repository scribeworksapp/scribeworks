namespace ScribeWorks.WebApi.Tests.Speakers.Kit;

public sealed record SpeakerRead(Guid Id, int Number, string? Name, Guid? MergedIntoId, DateTimeOffset? RemovedAt);
