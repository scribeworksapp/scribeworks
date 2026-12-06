namespace ScribeWorks.WebApi.Features.Summaries.Data;

// Server templates are the built-ins plus any an admin adds (everyone can use them); personal ones belong to one person.
// A built-in is a server template whose BuiltInKey is set.
public enum SummaryTemplateScope
{
    Server,
    Personal,
}
