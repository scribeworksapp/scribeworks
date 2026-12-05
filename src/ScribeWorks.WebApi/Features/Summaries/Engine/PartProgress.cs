namespace ScribeWorks.WebApi.Features.Summaries.Engine;

// Reported by the engine: how far it is, and the notes of a part that has just finished (null otherwise). A one-part
// transcript reports Summarising 0 of 1 then 1 of 1, and never Combining.
public sealed record PartProgress(PartPhase Phase, int Done, int Total, PartNote? Finished);
