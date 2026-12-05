namespace ScribeWorks.WebApi.Features.SummarySettings.Contracts;

// A template the person can pick as their fixed one, with its own In Detect flag (the ticks in W16, D25).
public sealed record DefaultChoiceView(Guid Id, string Name, string Kind, bool InDetect);
