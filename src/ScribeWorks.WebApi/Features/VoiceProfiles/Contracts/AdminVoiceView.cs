namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>
/// Settings > Server > Voice profiles. Counts only, never who enrolled. KeyStoreLabel is set only when the key store isn't ready.
/// UnreadableLabel is set only when a stored print can't be read ("2 voice prints can't be read"): a count, never who.
/// </summary>
public record AdminVoiceView(
    bool Enabled,
    int UnusedMonths,
    string? PolicyUrl,
    IReadOnlyList<string> Checklist,
    string ProfilesLabel,
    string? TurnedOnLabel,
    string? ChecklistLabel,
    bool KeyStoreReady,
    string? KeyStoreLabel,
    string? UnreadableLabel,
    string LawUrl);
