namespace ScribeWorks.WebApi.Features.Cleanup.Engine;

// Decides whether a cleaned segment still says what the raw one said (D13).
public static class MeaningGuard
{
#pragma warning disable S1135 // The TODO marks temporary behaviour, as the brief asks.
    // TODO: replaced by the real check (share of raw content words kept, per mode); for now every segment is kept.
    public static bool Keep(string raw, string clean, CleanupMode mode) => true;
#pragma warning restore S1135
}
