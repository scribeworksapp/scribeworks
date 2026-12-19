namespace ScribeWorks.WebApi.Features.VoiceProfiles;

/// <summary>One signed consent as a line of the downloadable consent record. LivesOutside is the places the person confirmed they live and work outside,
/// joined with "; "; null for an ordinary consent.</summary>
public record ConsentRecordRow(
    DateTimeOffset At,
    string ConsentVersion,
    string ConsentHash,
    string SignedName,
    string? Locale,
    string Client,
    string? PolicyUrl,
    string? LivesOutside = null);
