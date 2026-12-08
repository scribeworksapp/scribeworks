namespace ScribeWorks.WebApi.Features.Summaries.Data;

// One saved text of a summary (D4). Numbers run 1, 2, 3 per recording and are never reused. Model and Host are null for a
// hand edit. ByUserId is the person who saved or asked for it.
public class SummaryVersion
{
    public Guid RecordingId { get; set; }

    public int Number { get; set; }

    public required string Markdown { get; set; }

    public SummaryVersionKind Kind { get; set; }

    public Guid? TemplateId { get; set; }

    public string? TemplateName { get; set; }

    public int? TemplateVersion { get; set; }

    public bool Detected { get; set; }

    public string? Model { get; set; }

    public string? Host { get; set; }

    public int Parts { get; set; }

    // The title the model proposed with this text (D22), carried forward by a hand edit or a restore. Null when it gave none.
    public string? SuggestedTitle { get; set; }

    // The run of LLM calls that made this version (LlmCall.RunId). Null for a hand edit and for versions from before SCR-6.
    public Guid? RunId { get; set; }

    public Guid? ByUserId { get; set; }

    public DateTimeOffset MadeAt { get; set; }
}
