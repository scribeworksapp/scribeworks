namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>GET /api/recordings (C2). TotalDurationMs sums the listed recordings (deleted ones never count). IsEmpty is true only when the caller has no recordings at all.</summary>
public record RecordingsPageView(
    IReadOnlyList<RecordingRow> Rows,
    IReadOnlyList<SourceCount> Sources,
    int Total,
    long TotalDurationMs,
    bool IsEmpty);
