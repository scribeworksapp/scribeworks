namespace ScribeWorks.WebApi.Features.Cleanup.Data;

// A vocabulary fix inside a clean segment: Start and End are character offsets into CleanSegment.Text (End exclusive), List is
// "mine" or "server". Stored as JSON in CleanSegment.FixesJson.
public sealed record CleanSegmentFix(int Start, int End, Guid TermId, string HeardAs, string WriteAs, string List);
