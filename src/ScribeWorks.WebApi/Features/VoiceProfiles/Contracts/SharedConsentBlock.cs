namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>
/// The consent for shared matching (W5, W6), as plain strings with no markup. Intro opens the sign-only screen for someone who
/// already has a profile; CreateIntro opens the consent for someone with no profile who picks Everyone's recordings. Paragraphs
/// follow either one. ResidenceLabel names the admin's places; ResidenceHelp sits under it. PolicyUrl is the admin's retention-policy
/// link, null when there is none.
/// </summary>
public record SharedConsentBlock(
    string Version,
    string Title,
    string Intro,
    IReadOnlyList<string> Paragraphs,
    string CreateIntro,
    string TickLabel,
    string ResidenceLabel,
    string ResidenceHelp,
    string SignLabel,
    string AgreeLabel,
    string? PolicyUrl,
    string LawUrl);
