namespace ScribeWorks.WebApi.Features.Corrections.Contracts;

/// <summary>
/// POST /api/recordings/{id}/segments/{index}/correction (C2). View is "clean" or "raw": the text the person edited. Text is the
/// new line (empty removes it, D25) and ExpectedText is the line as the person saw it, so a line that changed meanwhile is refused.
/// </summary>
public record CorrectLineRequest(string View, string Text, string ExpectedText);
