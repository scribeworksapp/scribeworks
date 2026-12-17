using ScribeWorks.WebApi.Features.Summaries.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>
/// One row of the recordings list (C2, C4). Access is "owner", "view" or "link". SharingLabel is set on the caller's own rows,
/// SharedLabel on rows shared with them; PhoneName is null on others' rows.
/// </summary>
public record RecordingRow(
    Guid Id,
    string Title,
    [param: PhoneValues("mic", "file", "plaud")] string SourceKind,
    string SourceLabel,
    string RecordedLabel,
    string LengthLabel,
    int Words,
    string? PhoneName,
    bool StartedFromLockScreen,
    bool HasAudio,
    string OwnerName,
    string? OwnerPhotoUrl,
    [param: PhoneValues("owner", "view", "link")] string Access,
    string? SharingLabel,
    string? SharedLabel,
    SummaryRowView Summary);
