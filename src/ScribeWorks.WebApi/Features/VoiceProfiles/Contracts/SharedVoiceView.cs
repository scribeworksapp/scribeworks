using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>
/// The "Where you're named" choice on Settings > Voice profile. State is "own" (My recordings only), "everyone", "paused" (signed
/// while the admin has shared matching off) or "needs_consent" (what they signed has changed). NoticeLabel is set only when paused
/// and when needs_consent. The choice is shown only when the page's own state is ready. Named is set in any state while a match
/// with the person stands, and is null otherwise.
/// </summary>
public record SharedVoiceView(
    [param: PhoneValues("own", "everyone", "paused", "needs_consent")] string State,
    string OwnLabel,
    string EveryoneLabel,
    string? NoticeLabel,
    SharedNamedView? Named,
    SharedConsentBlock Consent);
