namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>
/// What the owner's own phone downloads. The only record that carries a print: Print is the float32 little-endian vector in base64,
/// null unless State is "ready". No other contract holds a print.
/// </summary>
public record PhoneVoiceProfile(
    string State,
    string? Version,
    string? ModelSha,
    int? Dim,
    string? Print,
    double? MatchAt,
    double? MarginAt);
