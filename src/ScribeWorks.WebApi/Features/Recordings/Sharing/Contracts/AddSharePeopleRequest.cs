namespace ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;

/// <summary>POST /api/recordings/{id}/sharing/people (C5).</summary>
public record AddSharePeopleRequest(IReadOnlyList<Guid> UserIds);
