namespace ScribeWorks.WebApi.Features.Summaries.Contracts;

/// <summary>The side panel's Summary block, all pre-formatted labels. Detected, RunnerUp and SampleRead are null unless Detect chose the template.</summary>
public record SummaryDetailsView(
    string Template,
    string? Detected,
    string? RunnerUp,
    string? SampleRead,
    string Made,
    string Model,
    string SentTo,
    string Parts,
    string Versions);
