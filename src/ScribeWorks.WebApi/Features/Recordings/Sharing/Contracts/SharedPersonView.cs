namespace ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;

/// <summary>A person the recording is shared with by name (C5). Level is always "view" (D6); OpenedLabel is null until they open it.</summary>
public record SharedPersonView(Guid UserId, string Name, string Email, string? PhotoUrl, string Level, string AddedLabel, string? OpenedLabel);
