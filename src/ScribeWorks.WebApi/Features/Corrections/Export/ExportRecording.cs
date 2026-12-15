namespace ScribeWorks.WebApi.Features.Corrections.Export;

// A recording with at least one exported line. Id and Person are the export's own numbers (r0001, p01), never real ids (D51).
public record ExportRecording(string Id, string Person, string AudioBlobKey, IReadOnlyList<ExportLine> Lines);
