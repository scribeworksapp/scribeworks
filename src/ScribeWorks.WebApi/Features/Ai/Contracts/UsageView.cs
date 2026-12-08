namespace ScribeWorks.WebApi.Features.Ai.Contracts;

/// <summary>GET /api/settings/usage (L6). Scope is server or mine; ByPerson is empty for a member.</summary>
public record UsageView(
    string Scope,
    string Month,
    string MonthLabel,
    IReadOnlyList<UsageMonthView> Months,
    IReadOnlyList<UsageCardView> Cards,
    IReadOnlyList<UsageTaskRowView> ByTask,
    IReadOnlyList<UsagePersonRowView> ByPerson,
    string Footnote);
