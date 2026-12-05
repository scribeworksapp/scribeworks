namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

/// <summary>GET /api/speaker-names?q=prefix (K3): the caller's own names, most used first, at most 8.</summary>
public record SpeakerNamesView(IReadOnlyList<SpeakerNameRow> Names);
