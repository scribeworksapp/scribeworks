using ScribeWorks.WebApi.Features.Tags;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Summaries.Contracts;

/// <summary>
/// The summary card (C1): GET /api/recordings/{id}/summary, and RecordingPageView.Summary, for the web cookie and the phone bearer alike.
/// State is one of <see cref="SummaryStates"/>. While a job runs (state queued, detecting, summarising or combining) the content fields still
/// show the current version if there is one, and Regenerating says what is being made. PollAfterMs is null when nothing is running: readers poll only while it is set.
/// TranscriptChanged is true when a correction was saved after the summary was made (D4). Tags is the owner's own list of the recording's tags (empty when none, in every state) and null for anyone else.
/// </summary>
public record SummaryCardView(
    [param: PhoneValues("none", "notSetUp", "tooShort", "queued", "detecting", "summarising", "combining", "waiting", "failed", "ready")] string State,
    string StateLabel,
    string? StateDetail,
    int? PartsDone,
    int? PartsTotal,
    int? PollAfterMs,
    SummaryTemplateRef? Template,
    NotSureView? NotSure,
    string? Regenerating,
    string? EditedLabel,
    string? MadeLabel,
    bool OlderTemplateVersion,
    string? Error,
    bool CanSetUp,
    string? Overview,
    IReadOnlyList<SummarySectionView> Sections,
    string? Markdown,
    string? CopyText,
    SummaryDetailsView? Details,
    string? SuggestedTitle,
    bool TranscriptChanged,
    IReadOnlyList<TagView>? Tags);
