namespace ScribeWorks.WebApi.Features.Summaries.Data;

// A prompt template: sections plus free instructions (D20). ScribeWorks adds the output format, times and language.
// Version goes up on every edit, and summaries remember the version they were made with (D19). For a built-in, BuiltInKey
// is its stable key, Changed says an admin edited it (D18), and BuiltInContentVersion is the version of the text in code it
// was written from, so an upgrade can refresh an unchanged one and only flag a changed one.
public class SummaryTemplate
{
    public const int NAME_MAX = 60;

    public Guid Id { get; set; }

    public SummaryTemplateScope Scope { get; set; }

    public Guid? OwnerUserId { get; set; }

    public string? BuiltInKey { get; set; }

    public int BuiltInContentVersion { get; set; }

    public required string Name { get; set; }

    // The name of the template this one was copied from, when it is a duplicate. A snapshot: it does not follow renames.
    public string? DuplicatedFromName { get; set; }

    public required string WhenToUse { get; set; }

    public required string Instructions { get; set; }

    public bool InDetect { get; set; }

    public int Version { get; set; } = 1;

    public bool Changed { get; set; }

    public int SortOrder { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}
