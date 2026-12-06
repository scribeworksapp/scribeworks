using ScribeWorks.WebApi.Features.Cleanup.Engine;

namespace ScribeWorks.WebApi.Features.Cleanup;

/// <summary>
/// One unit of clean-up work. Mode is the mode a person asked for, null to use their default. PartIndex retries one failed part.
/// RequestedByUserId is null for an upload. TriggerTermId is the vocabulary term whose add queued the job.
/// </summary>
public record CleanupJob(
    Guid RecordingId,
    CleanupJobReason Reason,
    CleanupMode? Mode = null,
    int? PartIndex = null,
    Guid? RequestedByUserId = null,
    Guid? TriggerTermId = null);
