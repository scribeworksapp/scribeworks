using ScribeWorks.WebApi.Features.Cleanup.Data;

namespace ScribeWorks.WebApi.Features.Corrections;

// Correcting waits while a clean-up is queued or running: it would write over the corrected lines (S6).
public static class CorrectionWaits
{
    public const string Label = "Cleaning up… You can correct lines when it's done.";

    public static bool IsCleaning(CleanTranscriptState? state) => state is CleanTranscriptState.Queued or CleanTranscriptState.Running;
}
