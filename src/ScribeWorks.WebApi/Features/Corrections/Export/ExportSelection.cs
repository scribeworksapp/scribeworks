namespace ScribeWorks.WebApi.Features.Corrections.Export;

// The lines an export holds, before any clip is cut (C5). LeftOut counts the lines the selection itself dropped.
public record ExportSelection(int Days, IReadOnlyList<ExportRecording> Recordings, IReadOnlyList<ExportLeftOut> LeftOut);
