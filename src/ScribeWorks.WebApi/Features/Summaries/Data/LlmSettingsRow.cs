namespace ScribeWorks.WebApi.Features.Summaries.Data;

// The single settings row (Id is always 1): the one OpenAI-compatible endpoint (D1), the switches, and the default for
// people who haven't chosen. Environment variables win over these (D12). The key is sealed with data protection and is
// never sent back to a browser: only KeyLast4 is.
public class LlmSettingsRow
{
    public const int SINGLE_ID = 1;

    public int Id { get; set; } = SINGLE_ID;

    public string? BaseUrl { get; set; }

    public string? ProtectedApiKey { get; set; }

    public string? KeyLast4 { get; set; }

    public string? Model { get; set; }

    public int? ContextTokens { get; set; }

    public int? RequestTimeoutSeconds { get; set; }

    public bool AutoSummarise { get; set; } = true;

    public SummaryMode DefaultMode { get; set; } = SummaryMode.Detect;

    public Guid? DefaultTemplateId { get; set; }

    public bool BackfillRunning { get; set; }

    // OpenRouter calls ask for hosts that don't keep the text (D9). On unless an admin turns it off.
    public bool DenyDataCollection { get; set; } = true;
}
