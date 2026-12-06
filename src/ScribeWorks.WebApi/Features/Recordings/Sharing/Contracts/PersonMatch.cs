namespace ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;

/// <summary>One person in the Share dialog's search (C5).</summary>
public record PersonMatch(Guid UserId, string Name, string Email, string? PhotoUrl);
