namespace ScribeWorks.WebApi.Features.Cleanup.Data;

// A word to write the way the person wants. OwnerUserId null is the server list. Written only through VocabularyWriter.
public class VocabularyTerm
{
    public Guid Id { get; set; }

    public Guid? OwnerUserId { get; set; }

    public required string WriteAs { get; set; }

    public string? Note { get; set; }

    public VocabularySource Source { get; set; }

    public Guid AddedByUserId { get; set; }

    public DateTimeOffset AddedAt { get; set; }
}
