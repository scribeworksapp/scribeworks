namespace ScribeWorks.WebApi.Features.Summaries.Llm;

// What a provider reported for one call. ReportedCostUsd is null when the reply carried no cost.
public sealed record LlmUsage(int InputTokens, int OutputTokens, decimal? ReportedCostUsd);
