namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>
/// The consent the person signs (V2), as plain strings with no markup. PolicyUrl is the admin's retention-policy link, null when
/// there is none. LawUrl is the "Voice profiles and the law" page.
/// </summary>
public record VoiceConsentBlock(
    string Version,
    string Title,
    IReadOnlyList<string> Paragraphs,
    string TickLabel,
    string SignLabel,
    string AgreeLabel,
    string? PolicyUrl,
    string LawUrl);
