namespace ScribeWorks.WebApi.Features.Agents.Settings.Views;

// GET /api/agents/activity (activity-page.json): the caller's own rows from the last 30 days, newest first, 50 a page.
public sealed record ActivityPageView(
    IReadOnlyList<ActivityAgent> Agents,
    IReadOnlyList<ActivityRow> Rows,
    string? NextCursor);
