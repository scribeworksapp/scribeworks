namespace ScribeWorks.WebApi.Features.VoiceProfiles.Contracts;

/// <summary>
/// Shared matching on Settings > Server > Voice profiles (W1, W2). Places is the list of places whose residents can't sign up for
/// it. Checklist is the four things to tick. TurnedOnLabel and ChecklistLabel are set only while on. SignedCount and ProfileCount
/// are counts, never who.
/// </summary>
public record AdminSharedView(
    bool Enabled,
    IReadOnlyList<string> Places,
    IReadOnlyList<string> Checklist,
    string CoversLabel,
    string? TurnedOnLabel,
    string? ChecklistLabel,
    string SignedLabel,
    int SignedCount,
    int ProfileCount);
