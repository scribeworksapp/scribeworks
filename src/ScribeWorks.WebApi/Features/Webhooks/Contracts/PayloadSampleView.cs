namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>A pretty-printed example body for one event, with links and with the text (H3).</summary>
public record PayloadSampleView(
    string Type,
    string WithLinks,
    string WithText);
