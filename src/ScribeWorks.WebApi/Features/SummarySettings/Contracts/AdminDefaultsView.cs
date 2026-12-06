namespace ScribeWorks.WebApi.Features.SummarySettings.Contracts;

// W12 "Defaults": the auto switch, what new people get (detect or a fixed template) and the backfill status.
public sealed record AdminDefaultsView(bool AutoSummarise, string NewPeopleMode, Guid? NewPeopleTemplateId, string? NewPeopleTemplateName, BackfillStatusView Backfill);
