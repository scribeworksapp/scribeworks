namespace ScribeWorks.WebApi.Features.Corrections.Export;

// Kind is misheard, cleanup, formatting or removed.
public record ExportChange(string Kind, string Before, string After, string? CleanBefore, string? CleanAfter);
