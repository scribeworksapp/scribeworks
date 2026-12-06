namespace ScribeWorks.WebApi.Features.Recordings.Sharing.Contracts;

/// <summary>GET /api/people?q= (C5).</summary>
public record PeopleSearchView(IReadOnlyList<PersonMatch> People);
