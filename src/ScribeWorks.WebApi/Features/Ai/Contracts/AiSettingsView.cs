namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>GET /api/settings/ai (L3). A member and a device session get IsAdmin false and no providers. NotSetUp is true while no task has a model (S17).</summary>
public record AiSettingsView(
    bool IsAdmin,
    bool NotSetUp,
    string? NotSetUpNote,
    bool LockedByEnvironment,
    string PrivacyNote,
    bool DenyDataCollection,
    string DenyDataCollectionNote,
    IReadOnlyList<ProviderView> Providers,
    IReadOnlyList<TaskModelView> Tasks);
