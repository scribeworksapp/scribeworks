using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>
/// GET /api/recordings (C2, C4). TotalDurationMs sums the listed recordings (deleted ones never count). IsEmpty is true only
/// when the caller has no recordings of their own and nothing shared with them. Owner echoes the filter: "mine", "others" or "all".
/// </summary>
public record RecordingsPageView(
    IReadOnlyList<RecordingRow> Rows,
    IReadOnlyList<SourceCount> Sources,
    int Total,
    long TotalDurationMs,
    bool IsEmpty,
    [param: PhoneValues("mine", "others", "all")] string Owner,
    OwnerCounts Counts);
