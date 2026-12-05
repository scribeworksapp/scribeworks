namespace ScribeWorks.WebApi.Features.SummarySettings.Contracts;

// "Existing recordings" (W12): whether Summarise all is running, how many recordings have no summary, how many it has done this run, and the sentence to show.
public sealed record BackfillStatusView(bool Running, int WithoutSummary, int Done, string Label);
