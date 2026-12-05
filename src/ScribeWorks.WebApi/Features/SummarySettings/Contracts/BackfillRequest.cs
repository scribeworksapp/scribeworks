using System.ComponentModel.DataAnnotations;

namespace ScribeWorks.WebApi.Features.SummarySettings.Contracts;

// POST /api/settings/summaries/backfill (admin): start or stop Summarise all.
public sealed record BackfillRequest([param: Required, RegularExpression("^(start|stop)$")] string Action);
