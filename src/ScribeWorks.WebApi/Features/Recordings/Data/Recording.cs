using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Transcription.Data;

namespace ScribeWorks.WebApi.Features.Recordings.Data;

// One recording from any source. Unique per user on (SourceKind, ExternalId), deleted or not. Soft delete only: DeletedAt.
public class Recording
{
    public const int TITLE_MAX = 200;

    public const int EXTERNAL_ID_MAX = 200;

    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public SourceKind SourceKind { get; set; }

    public required string SourceName { get; set; }

    public required string ExternalId { get; set; }

    public required string Title { get; set; }

    // When someone last renamed the recording (web, phone or MCP). Null while it still has its upload title (D18)
    // or the one its summary gave it (SCR-1604).
    public DateTimeOffset? TitleChangedAt { get; set; }

    // An instant is stored as UTC ticks, so the offset the phone recorded in is kept beside it for the labels.
    public DateTimeOffset RecordedAt { get; set; }

    public int RecordedOffsetMinutes { get; set; }

    public TimeSpan RecordedOffset => TimeSpan.FromMinutes(RecordedOffsetMinutes);

    public long DurationMs { get; set; }

    public string? PhoneName { get; set; }

    public string? Language { get; set; }

    public string? Engine { get; set; }

    public int Words { get; set; }

    public string? AudioBlobKey { get; set; }

    public string? AudioContentType { get; set; }

    public long? AudioBytes { get; set; }

    public DateTimeOffset UploadedAt { get; set; }

    public DateTimeOffset? CopiedAt { get; set; }

    public DateTimeOffset? TranscribedAt { get; set; }

    // False keeps the recording out of every webhook, personal and server.
    public bool SendToWebhooks { get; set; } = true;

    // Bookmark offsets into the recording in ms, ascending, no duplicates; one JSON text column. Nothing reads them back yet.
    public IReadOnlyList<long> BookmarksMs { get; set; } = [];

    // The languages that were on while recording, from the phone: one JSON text column, null when the phone sent none (K6).
    public IReadOnlyList<RecordingLanguageSpan>? Languages { get; set; }

    // How the recording was started; the phone sends it on create. Existing rows are App.
    public RecordingStartedFrom StartedFrom { get; set; } = RecordingStartedFrom.App;

    public DateTimeOffset? DeletedAt { get; set; }

    public LinkScope LinkScope { get; set; } = LinkScope.People;

    public SpeakersState SpeakersState { get; set; }

    // 0-100 while a run is queued or running.
    public int SpeakersProgress { get; set; }

    // Words for a person, when the last run failed.
    public string? SpeakersError { get; set; }

    public DateTimeOffset? SpeakersFoundAt { get; set; }

    public string? SpeakersEngine { get; set; }

    // The count the person gave when they asked to identify again.
    public int? SpeakersExpected { get; set; }

    // What the queued run was asked to do with names and fixes already made.
    public bool SpeakersKeepFixes { get; set; }

    // Where the stored speakers were found. None until a run or an upload with speakers has written them.
    public SpeakersSource SpeakersSource { get; set; }

    // The phone's name when it found the speakers.
    public string? SpeakersPhoneName { get; set; }

    // Server transcription. None for a recording the phone transcribed.
    public TranscribeState TranscribeState { get; set; }

    // The speech model reference (local/<id> or cloud/<provider>/<model>) the run uses, and why it was replaced, if it was.
    public string? TranscribeModel { get; set; }

    public string? TranscribeModelNote { get; set; }

    // 0-100 while a run is queued or running.
    public int TranscribeProgress { get; set; }

    // Words for a person, when the last run failed.
    public string? TranscribeError { get; set; }

    public int TranscribeAttempts { get; set; }

    public DateTimeOffset? TranscribeQueuedAt { get; set; }

    // The instance that holds the claim, and when the claim runs out unless it is renewed.
    public string? TranscribeClaimedBy { get; set; }

    public DateTimeOffset? TranscribeLeaseUntil { get; set; }

    // Who asked for the run, for the usage row.
    public Guid? TranscribeRequestedBy { get; set; }
}
