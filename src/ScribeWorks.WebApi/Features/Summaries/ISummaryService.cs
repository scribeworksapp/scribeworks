using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Features.Summaries.Contracts;

namespace ScribeWorks.WebApi.Features.Summaries;

// The caller's summaries (C1, C2). Every method is scoped to the caller's own recordings: someone else's, a deleted one or an unknown id is a
// NotFoundException (404). "Has a summary" means the recording has a current version; "failed" is state failed; "none" is no current version
// and nothing queued, running or failed (so none, notSetUp and tooShort count as none).
public interface ISummaryService
{
    Task<SummaryCardView> GetAsync(Guid recordingId);

    // Summarise now, regenerate, or take a Detect choice: queues a job and returns the card with the new state (202).
    // model is a Regenerate pick: 400 unknown_model when it doesn't resolve, 400 model_not_allowed when a member picks one no task uses.
    Task<SummaryCardView> SummariseAsync(Guid recordingId, Guid? templateId, ModelRefView? model);

    // Saves a hand edit as a new version. A blank text is a BadRequestException.
    Task<SummaryCardView> EditAsync(Guid recordingId, string markdown);

    Task<SummaryVersionsView> VersionsAsync(Guid recordingId);

    Task<SummaryCardView> RestoreAsync(Guid recordingId, int number);

    // format is "md", "txt" or "both" (the summary, then the transcript); anything else is a BadRequestException.
    Task<SummaryFile> DownloadAsync(Guid recordingId, string format);

    // Hides the suggested title for good (404 for someone else's recording) and returns the card.
    Task<SummaryCardView> DismissTitleSuggestionAsync(Guid recordingId);
}
