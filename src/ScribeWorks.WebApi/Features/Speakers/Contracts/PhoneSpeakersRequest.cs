using ScribeWorks.WebApi.Features.Recordings.Contracts;

namespace ScribeWorks.WebApi.Features.Speakers.Contracts;

/// <summary>
/// PUT /api/recordings/{id}/speakers/phone (C6). Segments[i] is the speaker (1 to Speakers.Count, or null) of the line with Index == i,
/// and is authoritative. Speakers and Segments are nullable only so that a missing one reaches
/// PhoneSpeakersRules, which answers 400 invalid_request (a non-nullable one would get the framework's own problem-details 400).
/// </summary>
public record PhoneSpeakersRequest(string? PhoneName, PhoneSpeakersInput? Speakers, IReadOnlyList<int?>? Segments);
