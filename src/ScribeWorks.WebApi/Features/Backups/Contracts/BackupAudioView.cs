namespace ScribeWorks.WebApi.Features.Backups.Contracts;

// Whether audio is in a folder, and what the switch for it costs.
public sealed record BackupAudioView(bool InFolder, string? Note);
