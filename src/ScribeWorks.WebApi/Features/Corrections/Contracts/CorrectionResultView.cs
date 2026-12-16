using ScribeWorks.WebApi.Features.Recordings.Contracts;

namespace ScribeWorks.WebApi.Features.Corrections.Contracts;

/// <summary>
/// The answer to a correction or an undo (C2): the row that was written, the recording page as it is now, and for a word swap the
/// vocabulary rule to offer (null for an undo and for anything that is not a swap).
/// </summary>
public record CorrectionResultView(Guid CorrectionId, RecordingPageView Page, WriteAsView? WriteAs);
