namespace ScribeWorks.WebApi.Features.Cleanup.Data;

// A form the speech model gets wrong, for one term. Text is lower-case and trimmed.
public class VocabularyHeardAs
{
    public Guid TermId { get; set; }

    public required string Text { get; set; }

    public DateTimeOffset AddedAt { get; set; }
}
