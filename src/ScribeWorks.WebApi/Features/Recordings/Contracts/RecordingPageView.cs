using ScribeWorks.WebApi.Features.Cleanup.Contracts;
using ScribeWorks.WebApi.Features.Speakers.Contracts;
using ScribeWorks.WebApi.Features.Summaries.Contracts;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Recordings.Contracts;

/// <summary>
/// GET /api/recordings/{id} (C2, C4); also the PATCH response. Access is "owner" or "viewer". SharingLabel is the owner's,
/// SharedLabel the viewer's; CanDownloadAudio is the owner's only (D7); PhoneName and UploadedLabel are null for a viewer.
/// Webhooks is the webhooks box (H5), the owner's only: null for a viewer, who must not see the owner's webhooks.
/// CanCorrect is true when the caller may correct lines of this recording (they joined Help improve transcription, it is theirs and has
/// audio on the server); CorrectWaitLabel says why correcting waits while clean-up runs (S6). Languages is null for a recording without spans (K6). Cleanup is the clean-up of the recording (SCR-4, C-CL1), as the caller sees it.
/// </summary>
public record RecordingPageView(
    Guid Id,
    string Title,
    [param: PhoneValues("mic", "file", "plaud")] string SourceKind,
    string SourceLabel,
    string RecordedLabel,
    string? UploadedLabel,
    string? CopiedLabel,
    string? TranscribedLabel,
    string LengthLabel,
    long DurationMs,
    int Words,
    string? PhoneName,
    bool StartedFromLockScreen,
    string? Engine,
    string? Language,
    RecordingLanguagesView? Languages,
    string? AudioUrl,
    string? AudioLabel,
    IReadOnlyList<SegmentView> Segments,
    SpeakersView Speakers,
    [param: PhoneValues("owner", "viewer")] string Access,
    string OwnerName,
    string? SharingLabel,
    string? SharedLabel,
    bool CanDownloadAudio,
    RecordingWebhooksView? Webhooks,
    SummaryCardView Summary,
    CleanupView Cleanup,
    bool CanCorrect,
    string? CorrectWaitLabel,
    TranscriptionStatusView Transcription);
