namespace ScribeWorks.WebApi.Features.Cleanup.Data;

// A part of the transcript the model could not clean: the raw segment indexes it covered, both inclusive. Stored as JSON in
// CleanTranscript.FailedPartsJson.
public sealed record FailedPart(int PartIndex, int FromIndex, int ToIndex);
