namespace ScribeWorks.WebApi.Features.Corrections.Export;

// What the rule says about one line: it goes in (Line), it is left out for a reason worth counting (LeftOut), or it is out by design
// (both null).
public record ExportLineResult(ExportedLine? Line, string? LeftOut)
{
    public static ExportLineResult Out { get; } = new(null, null);

    public static ExportLineResult Left(string reason) => new(null, reason);

    public static ExportLineResult In(ExportedLine line) => new(line, null);
}
