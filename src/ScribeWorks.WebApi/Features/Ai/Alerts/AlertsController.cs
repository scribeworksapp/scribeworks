using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Ai.Contracts;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Ai.Alerts;

[Route("api/settings/ai/alerts")]
public class AlertsController(IAiAlerts alerts) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<IReadOnlyList<AiAlertView>>(StatusCodes.Status200OK)]
    public Task<IReadOnlyList<AiAlertView>> Get() => alerts.ListAsync();
}
