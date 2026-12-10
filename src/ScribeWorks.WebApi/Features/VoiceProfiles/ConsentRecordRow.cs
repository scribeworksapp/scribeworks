namespace ScribeWorks.WebApi.Features.VoiceProfiles;

/// <summary>One signed consent as a line of the downloadable consent record.</summary>
public record ConsentRecordRow(
    DateTimeOffset At,
    string ConsentVersion,
    string ConsentHash,
    string SignedName,
    string? Locale,
    string Client,
    string? PolicyUrl);
