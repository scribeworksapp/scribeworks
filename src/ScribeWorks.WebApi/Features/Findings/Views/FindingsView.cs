namespace ScribeWorks.WebApi.Features.Findings.Views;

// GET /api/findings (findings/on.json, findings/off.json). Start is null while nothing is counted. TellAdmin asks for the
// one-time notice.
public sealed record FindingsView(FindingsStart? Start, bool TellAdmin);
