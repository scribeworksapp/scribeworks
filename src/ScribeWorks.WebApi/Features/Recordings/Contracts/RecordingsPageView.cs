namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>GET /api/recordings (C2). IsEmpty is true only when the caller has no recordings at all.</summary>
public record RecordingsPageView(
    IReadOnlyList<RecordingRow> Rows,
    IReadOnlyList<SourceCount> Sources,
    int Total,
    bool IsEmpty);
