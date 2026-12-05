namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>GET /api/storage (C2), admin only.</summary>
public record StorageView(string AudioLabel, int Recordings, string FreeLabel, string RetentionLabel);
