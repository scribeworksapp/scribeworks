using ScribeWorks.WebApi.Features.Cleanup.Engine;

namespace ScribeWorks.WebApi.Features.Corrections.Data;

// One change someone made to a line. Rows are never deleted: after insert only State and LineSnapshot change. It holds only the
// change, never a copy of the transcript; earlier versions are rebuilt by undoing the rows newest first (TranscriptHistory).
public class TranscriptCorrection
{
    public Guid Id { get; set; }

    public Guid RecordingId { get; set; }

    public Guid UserId { get; set; }

    public DateTimeOffset At { get; set; }

    public int SegmentIndex { get; set; }

    public long StartMs { get; set; }

    public long EndMs { get; set; }

    // Where the changed span starts in the raw line, before the change.
    public int CharStart { get; set; }

    // The smallest changed span of the raw line, cut at word boundaries. Whole lines when WholeLine is true.
    public required string RawBefore { get; set; }

    public required string RawAfter { get; set; }

    // The matching span of the clean line; null when the recording has no clean text.
    public string? CleanBefore { get; set; }

    public string? CleanAfter { get; set; }

    // Where the clean span starts in the clean line, before the change; null when there is no clean text. Undo puts CleanBefore back here.
    public int? CleanCharStart { get; set; }

    public CorrectionKind Kind { get; set; }

    // The row an undo or a restore acts on.
    public Guid? UndoesId { get; set; }

    public Guid TranscriptionRunId { get; set; }

    public CleanupMode? CleanupMode { get; set; }

    public string? CleanupModel { get; set; }

    public string? Language { get; set; }

    // The whole raw line, written only before Transcribe again deletes the line (D14).
    public string? LineSnapshot { get; set; }

    public CorrectionState State { get; set; } = CorrectionState.Applied;

    // The clean words could not be matched, so the four text fields hold whole lines.
    public bool WholeLine { get; set; }

    // A removed line's other fields as JSON, so Undo can put the line back (D25, D35).
    public string? RemovedLineJson { get; set; }
}
