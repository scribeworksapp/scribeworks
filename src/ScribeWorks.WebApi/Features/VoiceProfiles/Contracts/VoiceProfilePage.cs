using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>
/// Settings > Voice profile (V2). State is "off", "none", "ready", "needs_remake" or "needs_consent". Profile is null when the person
/// has none. RemakeLabel and ReconsentLabel are set only in their own state. Shared is the choice of where the person is named;
/// null when voice profiles are off, and when shared matching is off for someone who hasn't signed.
/// </summary>
public record VoiceProfilePage(
    [param: PhoneValues("off", "none", "ready", "needs_remake", "needs_consent")] string State,
    string? OffLabel,
    string ServerName,
    string RetentionLabel,
    string? DeletedLabel,
    VoiceConsentBlock Consent,
    IReadOnlyList<string> Passages,
    VoiceProfileSummary? Profile,
    string? RemakeLabel,
    string? ReconsentLabel,
    IReadOnlyList<VoicePlace> Places,
    SharedVoiceView? Shared = null);
