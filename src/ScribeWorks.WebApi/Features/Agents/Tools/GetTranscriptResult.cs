namespace ScribeWorks.WebApi.Features.Agents.Tools;

// One page of a transcript: at most 15 minutes of audio from From, stopping early at To. From and To are m:ss labels
// (h:mm:ss from an hour), as At is. Note is set only when the version asked for isn't the one returned. NextCursor starts the
// next page and is null on the last.
public sealed record GetTranscriptResult(
    ToolRecording Recording,
    string Version,
    string? Note,
    string From,
    string To,
    IReadOnlyList<TranscriptLine> Lines,
    string? NextCursor);
