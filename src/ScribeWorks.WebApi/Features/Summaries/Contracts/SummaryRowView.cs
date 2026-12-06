namespace ScribeWorks.WebApi.Features.Summaries.Contracts;

/// <summary>
/// The pill in the recordings list (RecordingRow.Summary). Kind is "has" (a current version), "running" (queued or being made, no current version),
/// "failed", or "none" (no current version and nothing queued, running or failed, so not set up and too short count as none). Label is the pill text.
/// </summary>
public record SummaryRowView(string Kind, string Label);
