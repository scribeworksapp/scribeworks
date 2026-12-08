using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;

namespace ScribeWorks.WebApi.Features.Cleanup.Data;

// A recording's clean-up: one row per recording, made when the first job is queued. It holds the job in hand and the figures of
// the text stored in CleanSegments. Raw segments are never changed.
public class CleanTranscript
{
    public Guid RecordingId { get; set; }

    public CleanTranscriptState State { get; set; }

    // The mode of the stored clean text. Set only on success.
    public CleanupMode? Mode { get; set; }

    // The mode the job in hand runs in.
    public CleanupMode RequestedMode { get; set; }

    public CleanTranscriptReason Reason { get; set; }

    // Who asked for the job in hand. Not a foreign key: it is a record of the request, and null for an upload.
    public Guid? RequestedByUserId { get; set; }

    // The vocabulary term whose add queued the job. Not a foreign key: the term may be deleted later.
    public Guid? TriggerTermId { get; set; }

    public int PartsDone { get; set; }

    public int PartsTotal { get; set; }

    // Stored as the JSON column FailedPartsJson.
    public IReadOnlyList<FailedPart> FailedParts { get; set; } = [];

    public LlmFailureKind? FailureKind { get; set; }

    public DateTimeOffset QueuedAt { get; set; }

    public DateTimeOffset? StartedAt { get; set; }

    // A vocabulary change arrived while the job was running, so it runs once more when it ends.
    public bool RerunRequested { get; set; }

    public DateTimeOffset? CleanedAt { get; set; }

    // The run of LLM calls that made the stored text (LlmCall.RunId). Null before SCR-6.
    public Guid? RunId { get; set; }

    // Set while State is Waiting (D16): the provider the job waits for and when it tries again.
    public Guid? WaitingForProviderId { get; set; }

    public DateTimeOffset? RetryAt { get; set; }

    public string? ModelName { get; set; }

    public int RemovedWords { get; set; }

    public int Rewrites { get; set; }

    public int VocabularyFixes { get; set; }

    public int KeptRawCount { get; set; }
}
