namespace ScribeWorks.WebApi.Features.Summaries.Data;

// What asked for the job: the upload, a person (Summarise, Regenerate, a Detect choice), or the backfill of old recordings.
public enum SummaryJobReason
{
    Upload,
    Requested,
    Backfill,
}
