namespace ScribeWorks.WebApi.Features.Summaries;

/// <summary>Why a summary job exists. AfterUpload: a recording was just created. Requested: someone pressed Summarise, Regenerate, Try again, or picked a template. Backfill: "Summarise all".</summary>
public enum SummaryJobReason
{
    AfterUpload,
    Requested,
    Backfill,
}
