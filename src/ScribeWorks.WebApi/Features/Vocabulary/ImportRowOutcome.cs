namespace ScribeWorks.WebApi.Features.Vocabulary;

// What one CSV row does to a list. Outcome is the contract's word ("new", "addsHeardAs", "skipped" or "problem"); a row that
// changes nothing or is a problem carries no Forms to write.
public sealed record ImportRowOutcome(
    int RowNumber, string WriteAs, IReadOnlyList<string> HeardAs, string? Note, string Outcome, string Label, bool CommonWord,
    IReadOnlyList<string> NewForms)
{
    public const string NEW = "new";
    public const string ADDS_HEARD_AS = "addsHeardAs";
    public const string SKIPPED = "skipped";
    public const string PROBLEM = "problem";

    public bool Changes => Outcome is NEW or ADDS_HEARD_AS;
}
