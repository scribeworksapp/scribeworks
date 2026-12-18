namespace ScribeWorks.WebApi.Features.Transcription.Contracts;

/// <summary>GET /api/admin/transcription (K7), and the reply of every write on it.</summary>
public record TranscriptionAdminView(
    bool Enabled,
    string EnabledNote,
    TranscriptionStatsView Stats,
    IReadOnlyList<LocalModelRowView> LocalModels,
    string MemoryLabel,
    string? InstancesLabel,
    string StorageLabel,
    string? StorageNote,
    bool CloudAllowed,
    string CloudNote,
    IReadOnlyList<CloudModelRowView> CloudModels,
    IReadOnlyList<SpeechProviderView> Providers,
    string? DefaultRef);
