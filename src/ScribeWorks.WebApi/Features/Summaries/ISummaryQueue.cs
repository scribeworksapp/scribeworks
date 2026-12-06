namespace ScribeWorks.WebApi.Features.Summaries;

/// <summary>Where summary work is queued: after upload, on request, and for the backfill ("Summarise all").</summary>
public interface ISummaryQueue
{
    Task EnqueueAsync(SummaryJob job);

    Task CancelBackfillAsync();
}
